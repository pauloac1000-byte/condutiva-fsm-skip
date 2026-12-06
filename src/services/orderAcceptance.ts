/**
 * Serviço do aceite incontestável do cliente na OS (única fonte de regra —
 * a interface só chama estes métodos).
 *
 * Opções:
 * 1. Assinatura direta no aparelho (primeira opção): gravar data, hora,
 *    localização (GPS; "localização não disponível" quando negado) e a
 *    versão dos documentos aceitos. Funciona offline: quando a OS está
 *    baixada no IndexedDB, o registro vai para a fila de sincronização
 *    (kind 'aceite') e o entregável "aceite" é anexado ao sincronizar.
 * 2. Aceite por e-mail (segunda opção, sem assinatura): motivo obrigatório,
 *    envio registrado como evento na OS (sem e-mail real — não há backend),
 *    destinatário = contato da planta (ou informado), token único simulado,
 *    MARCADO COMO RISCO MAIOR e EXIGE aprovação do Líder Técnico.
 *
 * Em qualquer opção, ressalva preenchida vira PENDÊNCIA na OS: a OS não pode
 * ser concluída enquanto houver pendência de aceite sem tratativa.
 *
 * RESTRIÇÃO ABSOLUTA: nunca há caminho para WhatsApp/print/foto de mensagem
 * como evidência de aceite — nenhuma função aqui aceita esse tipo de entrada.
 *
 * Permissões: técnico/parceiro coletam; Líder Técnico aprova/reprova o aceite
 * por e-mail; Gestor vê tudo. Quem resolve pendência (tratativa): gestor,
 * líder, técnico e parceiro (tratativa é de campo).
 */
import { exampleData } from '@/data/exampleData'
import type {
  AcceptanceEmailApproval,
  AcceptanceMethod,
  AcceptanceRecord,
  OrderPendency,
  ServiceOrder,
} from '@/data/exampleData'
import { currentAccessContext, PermissionDeniedError } from '@/services/accessControl'
import { ValidationError } from '@/services/clientService'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'
import { offlineService } from '@/services/offlineService'
import {
  documentsVersion,
  validateEmailReason,
  validateRecipientEmail,
  validateSignature,
  validateSignerName,
  validateSignerRole,
} from '@/services/acceptanceRules'

/** Busca a OS bruta (sem filtro de perfil) para mutação. */
function findOrder(id: string): ServiceOrder {
  const order = exampleData.orders.find((item) => item.id === id)
  if (!order) throw new Error('Ordem de serviço não encontrada.')
  return order
}

/** Perfis que podem coletar aceite em campo. */
const COLLECT_PROFILES = ['gestor', 'lider', 'tecnico', 'parceiro'] as const
/** Perfis que podem aprovar/reprovar aceite por e-mail. */
const APPROVE_PROFILES = ['gestor', 'lider'] as const

/** Entrada de aceite sincronizada offline (assinatura ou e-mail). */
export interface AcceptanceInput {
  method: AcceptanceMethod
  considerations?: string
  signerName?: string
  signerRole?: string
  signatureDataUrl?: string
  reservations?: string
  emailReason?: string
  recipientEmail?: string
  /** Momento da captura no aparelho (ISO). */
  capturedAt?: string
  latitude?: number
  longitude?: number
  /** Versão dos documentos calculada no aparelho (quando houver). */
  documentVersion?: string
}

/** Entrada do aceite por assinatura direta. */
export interface SignatureAcceptanceInput {
  clientConsiderations: string
  signerName: string
  signerRole: string
  /** DataURL da assinatura desenhada no canvas. */
  signatureDataUrl: string
  /** Ressalva opcional (vira pendência quando preenchida). */
  reservations?: string
  /** Localização capturada pelo chamador (GPS do aparelho). */
  location: { lat: number | null; lng: number | null }
}

/** Entrada do aceite por e-mail. */
export interface EmailAcceptanceInput {
  /** Motivo de não ter colhido a assinatura (obrigatório). */
  emailReason: string
  /** E-mail do responsável; quando vazio, usa o contato da planta. */
  recipientEmail?: string
  reservations?: string
}

export interface AcceptanceSnapshot {
  history: AcceptanceRecord[]
  pendencies: OrderPendency[]
}

function nowIso(): string {
  return new Date().toISOString()
}

/** Lista de documentos entregues ao cliente nesta OS (relatório + laudos). */
export function documentsForOrder(order: ServiceOrder): string[] {
  const documents = ['Relatório de serviço']
  if (order.assetId) {
    const asset = exampleData.assets.find((item) => item.id === order.assetId)
    if (asset) documents.push(`Laudo do sensor ${asset.model} (${asset.serialNumber})`)
  }
  return documents
}

function locationTextFor(location: { lat: number | null; lng: number | null }): string {
  if (location.lat === null || location.lng === null) return 'Localização não disponível'
  return `${location.lat.toFixed(6)}, ${location.lng.toFixed(6)}`
}

function appendOrderHistory(order: ServiceOrder, event: string, author: string): void {
  order.history.push({
    id: `${order.id}-H${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    date: nowIso(),
    event,
    author,
  })
}

/** Abre (ou reutiliza) a pendência de aceite para a ressalva informada. */
function openPendencyFor(order: ServiceOrder, reservations: string, author: string): string {
  const pendencies = (order.pendencies ??= [])
  const existing = pendencies.find((p) => p.source === 'aceite' && !p.resolved)
  if (existing) {
    existing.description = reservations
    existing.openedAt = nowIso()
    existing.openedBy = author
    return existing.id
  }
  const pendency: OrderPendency = {
    id: `pend-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    source: 'aceite',
    description: reservations,
    openedAt: nowIso(),
    openedBy: author,
    resolved: false,
  }
  pendencies.push(pendency)
  return pendency.id
}

function requireCollectPermission(author: string): { profile: string } {
  const context = currentAccessContext()
  if (!COLLECT_PROFILES.includes(context.profile as (typeof COLLECT_PROFILES)[number])) {
    throw new PermissionDeniedError('Seu perfil não coleta aceite do cliente.')
  }
  void author
  return { profile: context.profile }
}

function snapshotOf(order: ServiceOrder): AcceptanceSnapshot {
  return {
    history: cloneValue(order.acceptanceHistory ?? []),
    pendencies: cloneValue(order.pendencies ?? []),
  }
}

export const orderAcceptanceService = {
  /**
   * Opção 1 — assinatura direta no aparelho. Registra data, hora e
   * localização (GPS; "Localização não disponível" quando negado) e a versão
   * dos documentos. Online grava direto na OS; com a OS baixada no IndexedDB
   * (modo offline) grava na fila de sincronização e anexa o entregável
   * "aceite" ao sincronizar.
   */
  async saveSignatureAcceptance(
    orderId: string,
    input: SignatureAcceptanceInput,
  ): Promise<AcceptanceSnapshot> {
    await simulateLatency()
    requireCollectPermission(input.signerName)
    const forName = validateSignerName(input.signerName)
    if (forName) throw new ValidationError(forName)
    const forRole = validateSignerRole(input.signerRole)
    if (forRole) throw new ValidationError(forRole)
    const forSignature = validateSignature(input.signatureDataUrl)
    if (forSignature) throw new ValidationError(forSignature)

    const context = currentAccessContext()
    const record: AcceptanceRecord = {
      id: `ace-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      method: 'assinatura' as AcceptanceMethod,
      collectedBy: context.userName,
      collectedAt: nowIso(),
      clientConsiderations: input.clientConsiderations.trim() || undefined,
      signerName: input.signerName.trim(),
      signerRole: input.signerRole.trim(),
      signatureDataUrl: input.signatureDataUrl,
      timestamp: nowIso(),
      locationText: locationTextFor(input.location),
      locationLat: input.location.lat ?? undefined,
      locationLng: input.location.lng ?? undefined,
      reservations: input.reservations?.trim() || undefined,
      documents: documentsForOrder(findOrder(orderId)),
    }
    record.documentsHash = documentsVersion(record.documents ?? [])
    return orderAcceptanceService.commitAcceptance(orderId, record)
  },

  /**
   * Opção 2 — aceite por e-mail (sem assinatura). Motivo obrigatório;
   * destinatário = e-mail do contato da planta (ou o informado); token único
   * simulado; registra destinatário, data, hora e versão dos documentos;
   * marcado como RISCO MAIOR e fica pendente de aprovação do Líder Técnico.
   * NÃO envia e-mail de verdade (não há backend): o registro é o produto.
   */
  async saveEmailAcceptance(
    orderId: string,
    input: EmailAcceptanceInput,
  ): Promise<AcceptanceSnapshot> {
    await simulateLatency()
    requireCollectPermission(input.emailReason)
    const forReason = validateEmailReason(input.emailReason)
    if (forReason) throw new ValidationError(forReason)

    const context = currentAccessContext()
    const order = findOrder(orderId)
    const plant = exampleData.plants.find((item) => item.id === order.plantId)
    const plantEmail = plant?.contactEmail?.trim() || ''
    const recipient = (input.recipientEmail?.trim() || plantEmail).toLowerCase()
    const forEmail = validateRecipientEmail(recipient)
    if (forEmail) throw new ValidationError(forEmail)

    const documents = documentsForOrder(order)
    const record: AcceptanceRecord = {
      id: `ace-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      method: 'email',
      collectedBy: context.userName,
      collectedAt: nowIso(),
      timestamp: nowIso(),
      locationText: 'Localização não disponível',
      emailReason: input.emailReason.trim(),
      recipientEmail: recipient,
      emailToken: `aceite-${orderId.toLowerCase()}-${Math.random().toString(36).slice(2, 10)}`,
      documents,
      documentsHash: documentsVersion(documents),
      emailApproval: 'pendente',
      reservations: input.reservations?.trim() || undefined,
    }
    return orderAcceptanceService.commitAcceptance(orderId, record)
  },

  /**
   * Grava o aceite: online direto na OS (histórico + pendência + histórico
   * de eventos); offline (OS baixada no IndexedDB) na fila de sincronização
   * com payload PLANO (mesma forma de AcceptanceInput) — o applySyncItem
   * reconstrói o registro pela mesma regra e anexa o entregável "aceite".
   */
  async commitAcceptance(orderId: string, record: AcceptanceRecord): Promise<AcceptanceSnapshot> {
    const downloaded = await offlineService.isDownloaded(orderId).catch(() => false)
    if (downloaded) {
      const payload: AcceptanceInput = {
        method: record.method,
        considerations: record.clientConsiderations,
        signerName: record.signerName,
        signerRole: record.signerRole,
        signatureDataUrl: record.signatureDataUrl,
        reservations: record.reservations,
        emailReason: record.emailReason,
        recipientEmail: record.recipientEmail,
        capturedAt: record.timestamp,
        latitude: record.locationLat,
        longitude: record.locationLng,
        documentVersion: record.documentsHash,
      }
      await offlineService.saveOffline(
        orderId,
        'aceite',
        cloneValue(payload) as unknown as Record<string, unknown>,
      )
      return { history: [record], pendencies: [] }
    }
    return orderAcceptanceService.applyAcceptanceRecord(orderId, record)
  },

  /**
   * Recebe um aceite capturado no aparelho (fila de sincronização) e aplica o
   * registro na OS pela MESMA regra do online (applyAcceptanceRecord): histórico,
   * pendência de ressalva e evento. Não revalida assinatura e-mail em campo —
   * a validação aconteceu na coleta; dados faltosos são preservados como vieram.
   * NÃO é caminho para WhatsApp/print/foto: o método só admite assinatura/e-mail.
   */
  async registerAcceptance(
    orderId: string,
    input: AcceptanceInput,
    collectedBy: string,
  ): Promise<AcceptanceSnapshot> {
    const order = findOrder(orderId)
    const timestamp = input.capturedAt ?? nowIso()
    const documents = documentsForOrder(order)
    const record: AcceptanceRecord = {
      id: `ace-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      method: input.method,
      collectedBy,
      collectedAt: timestamp,
      timestamp,
      locationText:
        input.latitude !== undefined && input.longitude !== undefined
          ? locationTextFor({ lat: input.latitude, lng: input.longitude })
          : 'Localização não disponível',
      locationLat: input.latitude,
      locationLng: input.longitude,
      clientConsiderations: input.considerations,
      signerName: input.signerName,
      signerRole: input.signerRole,
      signatureDataUrl: input.signatureDataUrl,
      emailReason: input.emailReason,
      recipientEmail: input.recipientEmail,
      emailToken:
        input.method === 'email'
          ? `aceite-${orderId.toLowerCase()}-${Math.random().toString(36).slice(2, 10)}`
          : undefined,
      documents,
      documentsHash: input.documentVersion ?? documentsVersion(documents),
      emailApproval: input.method === 'email' ? 'pendente' : undefined,
      reservations: input.reservations,
    }
    return orderAcceptanceService.applyAcceptanceRecord(orderId, record)
  },

  /**
   * Aplica o registro de aceite na OS (online ou durante a sincronização):
   * histórico, pendência da ressalva e evento no histórico da OS.
   */
  async applyAcceptanceRecord(
    orderId: string,
    record: AcceptanceRecord,
  ): Promise<AcceptanceSnapshot> {
    const order = findOrder(orderId)
    const history = (order.acceptanceHistory ??= [])
    history.push(record)
    const author = record.collectedBy
    if (record.method === 'assinatura') {
      appendOrderHistory(
        order,
        `registrou aceite do cliente por assinatura de ${record.signerName} (${record.signerRole})` +
          ` — localização: ${record.locationText}`,
        author,
      )
    } else {
      appendOrderHistory(
        order,
        `registrou aceite por e-mail para ${record.recipientEmail} (RISCO MAIOR — aguarda` +
          ` aprovação do Líder Técnico; motivo: ${record.emailReason}; versão: ${record.documentsHash})`,
        author,
      )
    }
    if (record.reservations) {
      const pendencyId = openPendencyFor(order, record.reservations, author)
      record.pendencyId = pendencyId
      appendOrderHistory(
        order,
        `abriu pendência de aceite (ressalva): ${record.reservations}`,
        author,
      )
    }
    return snapshotOf(order)
  },

  /** Aprova (ou reprova) o aceite por e-mail — alçada do Líder/Gestor. */
  async reviewEmailAcceptance(
    orderId: string,
    recordId: string,
    decision: Extract<AcceptanceEmailApproval, 'aprovado' | 'reprovado'>,
    author: string,
  ): Promise<AcceptanceSnapshot> {
    await simulateLatency()
    const context = currentAccessContext()
    if (!APPROVE_PROFILES.includes(context.profile as (typeof APPROVE_PROFILES)[number])) {
      throw new PermissionDeniedError(
        'Apenas o Líder Técnico (ou o Gestor) aprova o aceite por e-mail.',
      )
    }
    const order = findOrder(orderId)
    const record = (order.acceptanceHistory ??= []).find((item) => item.id === recordId)
    if (!record || record.method !== 'email') {
      throw new ValidationError('Aceite por e-mail não encontrado nesta OS.')
    }
    if (record.emailApproval !== 'pendente') {
      throw new ValidationError('Este aceite por e-mail já foi avaliado.')
    }
    record.emailApproval = decision
    record.emailApprovedBy = author || context.userName
    record.emailApprovedAt = nowIso()
    appendOrderHistory(
      order,
      `${decision === 'aprovado' ? 'aprovou' : 'reprovou'} o aceite por e-mail` +
        ` (destinatário ${record.recipientEmail})`,
      author || context.userName,
    )
    return snapshotOf(order)
  },

  /** Registra a tratativa que resolve a pendência de aceite. */
  async resolvePendency(
    orderId: string,
    pendencyId: string,
    resolution: string,
    author: string,
  ): Promise<AcceptanceSnapshot> {
    await simulateLatency()
    const context = currentAccessContext()
    if (!COLLECT_PROFILES.includes(context.profile as (typeof COLLECT_PROFILES)[number])) {
      throw new PermissionDeniedError('Seu perfil não trata pendências de aceite.')
    }
    if (!resolution.trim()) throw new ValidationError('Descreva a tratativa da pendência.')
    const order = findOrder(orderId)
    const pendency = (order.pendencies ??= []).find((item) => item.id === pendencyId)
    if (!pendency) throw new ValidationError('Pendência não encontrada nesta OS.')
    if (pendency.resolved) throw new ValidationError('Esta pendência já foi resolvida.')
    pendency.resolved = true
    pendency.resolution = resolution.trim()
    pendency.resolvedBy = author || context.userName
    pendency.resolvedAt = nowIso()
    appendOrderHistory(
      order,
      `resolveu a pendência de aceite (tratativa: ${pendency.resolution})`,
      author || context.userName,
    )
    return snapshotOf(order)
  },
}
