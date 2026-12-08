import { exampleData, type OperationalAlert } from '@/data/exampleData'
import { currentAccessContext } from '@/services/accessControl'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'
import { certificationAlertDrafts, certificationAlertText } from '@/services/teamService'
import { SYNC_KIND_LABELS } from '@/services/offlineDb'
import { ensureDemoPartnerNetwork, partnerNetworkService } from '@/services/partnerNetworkService'

export type { OperationalAlert }

/**
 * Alertas de certificação gerados da equipe (não ficam em exampleData):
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
 * Alertas da Rede de Parceiros (mesmo padrão derivado das certificações):
 * documento/certificação de parceiro vencida (danger) ou vencendo em ≤ 30 dias
 * (warning). O id é estável por documento/certificação (`alerta-rede-<id>`),
 * então nunca duplica. Visíveis apenas a Gestor e Líder Técnico (Equipe sem
 * teamProfile não passa no filtro dos demais perfis).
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
  const base = [...exampleData.alerts, ...certificationAlerts(), ...partnerNetworkAlerts()].sort(
    (a, b) => b.date.localeCompare(a.date),
  )
  if (profile === 'gestor' || profile === 'lider') return base
  const myOrderIds = new Set(
    exampleData.orders
      .filter((order) => order.technicianId === exampleData.users[profile].technicianId)
      .map((order) => order.id),
  )
  const relatedOrders = new Set(
    exampleData.orders
      .filter((order) =>
        order.history.some((entry) => entry.author === exampleData.users[profile].name),
      )
      .map((order) => order.id),
  )
  return base.filter((alert) => {
    if (alert.type === 'Equipe') {
      return alert.teamProfile === profile
    }
    const orderInTitle = [...myOrderIds, ...relatedOrders].find((orderId) =>
      alert.title.includes(orderId),
    )
    if (profile === 'comercial') {
      return alert.type === 'SLA' && orderInTitle !== undefined
    }
    return orderInTitle !== undefined
  })
}

/**
 * Cria o alerta de "Proposta aceita" para o Líder Técnico quando uma OS é
 * aberta a partir de uma proposta. Usado pelo orderService.createFromProposal.
 */
export function notifyNewProposalOrder(orderId: string, proposalId: string, author: string): void {
  exampleData.alerts.unshift({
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
 * Gestor e Líder já veem todos os alertas em visibleAlerts — basta inserir o
 * registro aqui. Usado pelo calibrationReportService.
 */
export function notifyCalibrationReportIssue(
  orderId: string,
  title: string,
  issues: string[],
): void {
  exampleData.alerts.unshift({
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
 * download do técnico, mas a versão dele prevaleceu. Gestor e Líder já veem
 * todos os alertas em visibleAlerts — basta inserir o registro aqui.
 * Usado pelo offlineService ao sincronizar a fila offline.
 */
export function notifyConflictResolvedByTechnician(
  orderId: string,
  kind: string,
  savedBy: string,
): void {
  const kindLabel = SYNC_KIND_LABELS[kind as keyof typeof SYNC_KIND_LABELS] ?? kind
  exampleData.alerts.unshift({
    id: `alerta-conflito-${orderId}`,
    type: 'Conflito',
    severity: 'warning',
    title: `Conflito offline em ${orderId}`,
    description:
      `${savedBy} sincronizou "${kindLabel}" salvo offline em ${orderId}, ` +
      'mas a ordem mudou online depois do download. A versão do técnico prevaleceu — revise os dados.',
    date: new Date().toISOString(),
    read: false,
  })
}

/** Guarda de leitura dos alertas derivados (sobrevive ao re-render). */
const readCertificationAlertIds = new Set<string>()

function isCertificationAlert(alert: OperationalAlert): boolean {
  return alert.id.startsWith('alerta-cert-') || alert.id.startsWith('alerta-rede-')
}

export const alertService = {
  async list(): Promise<OperationalAlert[]> {
    await simulateLatency()
    const context = currentAccessContext()
    return cloneValue(visibleAlerts(context.profile))
  },

  async listUnread(): Promise<OperationalAlert[]> {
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
    alert.read = true
    return cloneValue(alert)
  },

  async markAllAsRead(): Promise<void> {
    await simulateLatency()
    const context = currentAccessContext()
    visibleAlerts(context.profile).forEach((alert) => {
      if (isCertificationAlert(alert)) {
        readCertificationAlertIds.add(alert.id)
      } else {
        alert.read = true
      }
    })
  },
}
