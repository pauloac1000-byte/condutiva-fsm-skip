/**
 * Alertas operacionais: derivados de dados reais (equipe, parceiros, estoque)
 * + alertas gerados em runtime (proposta, laudo, conflito de sincronização).
 * Sem exampleData: a lista é montada aqui em memória, com ids estáveis.
 */
import pb from '@/lib/pocketbase/client'
import { currentAccessContext } from '@/services/accessControl'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'
import { certificationAlertDrafts, certificationAlertText } from '@/services/teamService'
import { SYNC_KIND_LABELS } from '@/services/offlineDb'
import { ensureDemoPartnerNetwork, partnerNetworkService } from '@/services/partnerNetworkService'
import {
  derivedAlertsSnapshot,
  derivedReadAlertIds,
  registerDerivedAlert,
  removeDerivedAlert,
  type OperationalAlertBase,
} from './alertsStore'

export type OperationalAlert = OperationalAlertBase

/** Exportado para os serviços derivados registrarem alertas sem circular. */
export { registerDerivedAlert, removeDerivedAlert }

/**
 * Alertas de certificação gerados da equipe:
 * - vencida: severidade danger
 * - vence em ≤ 30 dias: severidade warning
 * O id é estável (alerta-cert-<id da certificação>), então o estado de
 * leitura não se duplica a cada render.
 */
function certificationAlerts(): OperationalAlert[] {
  return certificationAlertDrafts().map((draft) => {
    const text = certificationAlertText(draft)
    return {
      id: `alerta-cert-${draft.certId}`,
      type: 'Equipe' as const,
      severity: draft.severity,
      title: text.title,
      description: text.description,
      date: `${draft.expiresAt}T08:00:00`,
      read: false,
      teamProfile: draft.loginProfile,
    }
  })
}

/**
 * Alertas da Rede de Parceiros (mesmo padrão das certificações):
 * documento/certificação vencida (danger) ou vencendo em ≤ 30 dias (warning).
 * Id estável por documento/certificação (`alerta-rede-<id>`); visíveis a
 * Gestor e Líder Técnico (Equipe sem teamProfile não passa no filtro).
 */
function partnerNetworkAlerts(): OperationalAlert[] {
  ensureDemoPartnerNetwork()
  const today = new Date(new Date().toDateString()).getTime()
  return partnerNetworkService.expiryWarnings().map((warning) => {
    const days = Math.round(
      (new Date(`${warning.item.expiresAt}T00:00:00`).getTime() - today) / 86400000,
    )
    const quando = warning.item.state === 'vencida' ? 'vencida' : `vence em ${days} dia(s)`
    const [ano, mes, dia] = warning.item.expiresAt.split('-')
    return {
      id: `alerta-rede-${warning.item.id}`,
      type: 'Equipe' as const,
      severity: warning.item.state === 'vencida' ? ('danger' as const) : ('warning' as const),
      title: `Rede de parceiros — ${warning.item.label} (${warning.partnerName})`,
      description:
        `${warning.partnerName}: ${warning.item.label.toLowerCase()} ${quando} ` +
        `(validade ${dia}/${mes}/${ano}). Renove para manter o parceiro apto a receber OS.`,
      date: `${warning.item.expiresAt}T08:00:00`,
      read: false,
    }
  })
}

/**
 * Alertas visíveis por perfil:
 * - gestor e lider: todos (operação, estoque e equipe são da alçada deles)
 * - tecnico e parceiro: apenas os que citam as próprias ordens ou a própria pessoa
 *   — alertas de "Proposta" chegam ao Líder Técnico (lista completa acima)
 * - comercial: apenas os de SLA das ordens que ele acompanha
 */
function visibleAlerts(profile: string): OperationalAlert[] {
  const all = [
    ...derivedAlertsSnapshot(),
    ...certificationAlerts(),
    ...partnerNetworkAlerts(),
  ].sort((a, b) => b.date.localeCompare(a.date))
  if (profile === 'gestor' || profile === 'lider') return all
  const myOrderIds = new Set(
    derivedAlertsSnapshot()
      .filter((alert) => alert.teamProfile === profile || alert.orderId)
      .map((alert) => alert.orderId ?? '')
      .filter(Boolean),
  )
  return all.filter((alert) => {
    if (alert.type === 'Equipe') {
      return alert.teamProfile === profile
    }
    if (profile === 'comercial') {
      return alert.type === 'SLA'
    }
    return (
      alert.teamProfile === profile ||
      (alert.orderId !== undefined && myOrderIds.has(alert.orderId))
    )
  })
}

/**
 * Cria o alerta de "Proposta aceita" para o Líder Técnico quando uma OS é
 * aberta a partir de uma proposta. Usado pelo orderService.createFromProposal.
 */
export function notifyNewProposalOrder(orderId: string, proposalId: string, author: string): void {
  registerDerivedAlert({
    id: `alerta-proposta-${orderId}`,
    type: 'Proposta',
    severity: 'info',
    title: 'Proposta aceita — OS aberta',
    description: `${orderId} foi aberta a partir da proposta ${proposalId} por ${author}.`,
    date: new Date().toISOString(),
    read: false,
  })
}

/**
 * Alerta de laudo de calibração (Gestor/Líder): divergência de empresa/unidade
 * entre laudo e OS, ou laudo faltante de sensor marcado para calibração.
 * Usado pelo calibrationReportService.
 */
export function notifyCalibrationReportIssue(
  orderId: string,
  title: string,
  issues: string[],
): void {
  registerDerivedAlert({
    id: `alerta-laudo-${orderId}-${title}`,
    type: 'Laudo',
    severity: 'warning',
    title: `Laudo de calibração em ${orderId}`,
    description: `${title}: ${issues.join(' ')}`,
    date: new Date().toISOString(),
    read: false,
  })
}

/**
 * Alerta de conflito de sincronização offline: a OS mudou online depois do
 * download do técnico — NADA é sobrescrito. As duas versões (servidor e
 * técnico) ficam guardadas no aparelho (offlineConflictStore), a OS fica
 * marcada "Conflito a revisar" e o LÍDER TÉCNICO é avisado aqui. Usado pelo
 * offlineSyncSender e pelo offlineService (aviso antecipado no saveOffline).
 */
export function notifyConflictPendingLeader(orderId: string, kind: string, savedBy: string): void {
  const kindLabel = SYNC_KIND_LABELS[kind as keyof typeof SYNC_KIND_LABELS] ?? kind
  registerDerivedAlert({
    id: `alerta-conflito-${orderId}-${kind}`,
    type: 'Conflito',
    severity: 'warning',
    title: `Conflito offline em ${orderId}`,
    description:
      `${savedBy} salvou "${kindLabel}" offline em ${orderId}, mas a ordem mudou ` +
      'online depois do download. Nada foi sobrescrito: as duas versões estão guardadas ' +
      'e a OS aguarda revisão do Líder Técnico.',
    date: new Date().toISOString(),
    read: false,
  })
}

/** Compatibilidade: mesmo aviso ao Líder (mesmo id estável de alerta). */
export function notifyConflictResolvedByTechnician(
  orderId: string,
  kind: string,
  savedBy: string,
): void {
  notifyConflictPendingLeader(orderId, kind, savedBy)
}

/* ------------------------------------------------------------------ */
/* Conflitos PERSISTIDOS no sync_log (conflict = true)                 */
/* ------------------------------------------------------------------ */

/**
 * Alertas de conflito derivados do que já está gravado no banco: o sender
 * grava `conflict = true` no registro do item em `sync_log` — isso sobrevive
 * ao recarregar, então os avisos ao gestor também devem. Lido do PocketBase
 * uma vez por sessão (`syncConflictsHydrated`), com fallback silencioso
 * offline (o alerta local da sessão cobre o caso em que o banco está fora).
 */
let syncConflictsHydrated = false

function conflictAlertFromLog(orderId: string, kind: string, savedBy: string): OperationalAlert {
  const kindLabel = SYNC_KIND_LABELS[kind as keyof typeof SYNC_KIND_LABELS] ?? kind
  return {
    id: `alerta-conflito-${orderId}-${kind}`,
    type: 'Conflito',
    severity: 'warning',
    title: `Conflito offline em ${orderId}`,
    description:
      `${savedBy} salvou "${kindLabel}" offline em ${orderId}, mas a ordem mudou ` +
      'online depois do download. Nada foi sobrescrito: as duas versões estão guardadas ' +
      'e a OS aguarda revisão do Líder Técnico.',
    date: new Date().toISOString(),
    read: false,
  }
}

/**
 * Registra os alertas de conflito gravados no `sync_log` (conflict = true) e
 * ainda não derivados nesta sessão. Idempotente: `registerDerivedAlert` não
 * duplica por id estável. Chamado antes de cada listagem de alertas.
 */
export async function syncPersistedConflictAlerts(): Promise<void> {
  if (syncConflictsHydrated) return
  try {
    const records = (await pb.collection('sync_log').getFullList({
      filter: 'conflict = true',
      sort: '-created',
      requestKey: null,
    })) as unknown as Array<Record<string, unknown>>
    for (const record of records) {
      const orderId = typeof record.orderId === 'string' ? record.orderId : ''
      const kind = typeof record.kind === 'string' ? record.kind : ''
      const savedBy = typeof record.savedBy === 'string' ? record.savedBy : ''
      if (orderId && kind) {
        registerDerivedAlert(conflictAlertFromLog(orderId, kind, savedBy))
      }
    }
    syncConflictsHydrated = true
  } catch {
    // Offline ou falha de rede: segue com os alertas da sessão (o sender
    // registra o local no momento do conflito; na próxima listagem tenta de novo).
  }
}

/** Guarda de leitura dos alertas derivados (sobrevive ao re-render). */
const readCertificationAlertIds = derivedReadAlertIds

function isCertificationAlert(alert: OperationalAlert): boolean {
  return alert.id.startsWith('alerta-cert-') || alert.id.startsWith('alerta-rede-')
}

export const alertService = {
  async list(): Promise<OperationalAlert[]> {
    // Conflitos gravados no sync_log (conflict = true) entram como alertas
    // persistidos antes da listagem — o aviso sobrevive ao recarregar.
    await syncPersistedConflictAlerts()
    await simulateLatency()
    const context = currentAccessContext()
    return cloneValue(visibleAlerts(context.profile))
  },

  async listUnread(): Promise<OperationalAlert[]> {
    await syncPersistedConflictAlerts()
    await simulateLatency()
    const context = currentAccessContext()
    return cloneValue(
      visibleAlerts(context.profile).filter(
        (alert) =>
          !alert.read && !(isCertificationAlert(alert) && readCertificationAlertIds.has(alert.id)),
      ),
    )
  },

  async markAsRead(id: string): Promise<OperationalAlert> {
    await simulateLatency()
    const context = currentAccessContext()
    const alert = visibleAlerts(context.profile).find((item) => item.id === id)
    if (!alert) throw new Error('Alerta não encontrado ou sem permissão para alterá-lo.')
    if (isCertificationAlert(alert)) {
      readCertificationAlertIds.add(alert.id)
      return cloneValue({ ...alert, read: true })
    }
    return cloneValue({ ...alert, read: true })
  },

  async markAllAsRead(): Promise<void> {
    await simulateLatency()
    const context = currentAccessContext()
    visibleAlerts(context.profile).forEach((alert) => {
      if (isCertificationAlert(alert)) {
        readCertificationAlertIds.add(alert.id)
      }
    })
  },
}
