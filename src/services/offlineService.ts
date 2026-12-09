/**
 * Serviço do modo offline (PWA): download de OS da semana, gravação offline
 * dos registros de campo e sincronização automática ao voltar a conexão.
 *
 * Toda leitura/gravação passa pela camada de serviços existente (orderService,
 * triageService, serviceCatalogService, alertService) — nenhum backend novo é
 * inventado. O fluxo dos 12 status permanece intocado: a sincronização usa
 * apenas orderService.updateStatus/registerExecution quando já seria permitido
 * online, e nunca muda status por conta própria.
 */
import { cloneValue } from '@/services/serviceUtils'

import {
  fileToDataUrl,
  offlineOrders,
  offlineQueue,
  offlinePhotos,
  isOfflineStorageAvailable,
  SYNC_KIND_LABELS,
  type DownloadedOrder,
  type SyncItemKind,
  type SyncQueueItem,
} from './offlineDb'
import type { ServiceReportModel } from '@/data/exampleData'
import { orderService, type ServiceOrder } from './orderService'
import { serviceReportService } from './serviceReport'
import { triageService } from './triageService'
import { serviceCatalogService } from './serviceCatalogService'
import { assetService } from './assetService'
import { TRIAGE_SCRIPTS, exampleData } from '../data/exampleData'
import { currentAccessContext } from './accessControl'
import { notifyConflictResolvedByTechnician } from './alertService'
import { orderDeliverablesService } from './orderDeliverables'
import { orderAcceptanceService, type AcceptanceInput } from './orderAcceptance'

export type { SyncItemKind, SyncQueueItem, DownloadedOrder }

export { SYNC_KIND_LABELS }

/** Perfis que podem baixar OS da semana para o aparelho. */
export const OFFLINE_DOWNLOAD_PROFILES = ['gestor', 'lider', 'tecnico', 'parceiro'] as const

function isOnline(): boolean {
  return typeof navigator === 'undefined' ? true : navigator.onLine
}

function nowIso(): string {
  return new Date().toISOString()
}

/** OS "da semana": agendadas nos próximos 7 dias ou já em andamento do técnico. */
function isOrderOfThisWeek(order: {
  scheduledAt?: string
  technicianId?: string
  status: string
}): boolean {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const weekAhead = new Date(today)
  weekAhead.setDate(weekAhead.getDate() + 7)
  if (order.scheduledAt) {
    const scheduled = new Date(`${order.scheduledAt.slice(0, 10)}T12:00:00`)
    if (!Number.isNaN(scheduled.getTime()) && scheduled >= today && scheduled <= weekAhead) {
      return true
    }
  }
  // Sem agendamento dentro da semana: considera as já em execução/a caminho.
  return ['A caminho', 'Em execução'].includes(order.status)
}

/* ------------------------------------------------------------------ */
/* Download das OS da semana                                           */
/* ------------------------------------------------------------------ */

export interface DownloadBundle {
  order: Record<string, unknown>
  asset: Record<string, unknown> | null
  history: Array<Record<string, unknown>>
  checklist: Array<Record<string, unknown>>
  knowledge: Array<Record<string, unknown>>
  client: Record<string, unknown> | null
  plant: Record<string, unknown> | null
}

/** Monta o pacote completo de uma OS (ficha, histórico, checklist, conhecimento). */
async function buildBundle(orderId: string): Promise<DownloadBundle> {
  const orders = await orderService.list({})
  const order = orders.find((o) => o.id === orderId)
  if (!order) throw new Error(`Ordem ${orderId} não encontrada.`)

  // Ficha do ativo + histórico (AssetDetail usa assetService.get/getTimeline).
  let asset: Record<string, unknown> | null = null
  let history: Array<Record<string, unknown>> = []
  if (order.assetId) {
    try {
      asset = (await assetService.get(order.assetId)) as unknown as Record<string, unknown>
      history = (await assetService.getTimeline(order.assetId)) as unknown as Array<
        Record<string, unknown>
      >
    } catch {
      asset = null
    }
  }

  // Checklist do catálogo de serviços (mesmo tipo da OS quando possível).
  let checklist: Array<Record<string, unknown>> = []
  try {
    const catalog = await serviceCatalogService.list()
    const match =
      catalog.find((item) => item.name.toLowerCase() === order.type.toLowerCase()) ?? catalog[0]
    checklist = (match?.steps ?? []) as unknown as Array<Record<string, unknown>>
  } catch {
    checklist = []
  }

  // Base de conhecimento offline: roteiros de triagem (TRIAGE_SCRIPTS por
  // tipo de ativo) + soluções aplicadas em OS anteriores (triageSolutions).
  let knowledge: Array<Record<string, unknown>> = []
  try {
    const asset = order.assetId
      ? exampleData.assets.find((item) => item.id === order.assetId)
      : undefined
    const script = asset ? (TRIAGE_SCRIPTS[asset.type] ?? TRIAGE_SCRIPTS.Outro) : []
    const solutions = exampleData.triageSolutions.filter(
      (solution) => (asset ? solution.model === asset.model : false) || !asset,
    )
    knowledge = [
      ...solutions.map((solution) => ({ kind: 'solucao' as const, ...cloneValue(solution) })),
      ...script.map((question, index) => ({
        kind: 'roteiro' as const,
        ordem: index + 1,
        ...cloneValue(question),
      })),
    ]
  } catch {
    knowledge = []
  }

  const client = order.clientId
    ? (exampleData.clients.find((c) => c.id === order.clientId) ?? null)
    : null
  const plant = order.plantId
    ? (exampleData.plants.find((p) => p.id === order.plantId) ?? null)
    : null

  return {
    order: cloneValue(order) as unknown as Record<string, unknown>,
    asset,
    history,
    checklist,
    knowledge,
    client: client ? (cloneValue(client) as unknown as Record<string, unknown>) : null,
    plant: plant ? (cloneValue(plant) as unknown as Record<string, unknown>) : null,
  }
}

export const offlineService = {
  /** O armazenamento offline funciona neste navegador? */
  isSupported(): boolean {
    return isOfflineStorageAvailable()
  },

  /** Estamos online? (navigator.onLine) */
  isOnline,

  /**
   * Baixa as OS da semana para o aparelho: ficha do ativo, histórico,
   * checklist e base de conhecimento, gravados em IndexedDB.
   */
  async downloadWeekOrders(orderIds?: string[]): Promise<number> {
    if (!isOfflineStorageAvailable()) {
      throw new Error('Este navegador não suporta armazenamento offline.')
    }
    const context = currentAccessContext()
    if (
      !OFFLINE_DOWNLOAD_PROFILES.includes(
        context.profile as (typeof OFFLINE_DOWNLOAD_PROFILES)[number],
      )
    ) {
      throw new Error('Seu perfil não tem permissão para baixar OS offline.')
    }
    const orders = await orderService.list({})
    const targetOrders = orders.filter((order) => {
      if (orderIds) return orderIds.includes(order.id)
      return isOrderOfThisWeek(order)
    })
    for (const order of targetOrders) {
      const bundle = await buildBundle(order.id)
      const entry: DownloadedOrder = {
        orderId: order.id,
        order: bundle.order as unknown as Record<string, unknown>,
        asset: bundle.asset,
        history: bundle.history,
        checklist: bundle.checklist,
        knowledge: bundle.knowledge,
        client: bundle.client as unknown as Record<string, unknown> | null,
        plant: bundle.plant as unknown as Record<string, unknown> | null,
        downloadedAt: nowIso(),
        downloadedBy: context.userName,
      }
      await offlineOrders.put(entry)
    }
    return targetOrders.length
  },

  /** Lista as OS baixadas no aparelho. */
  async listDownloaded(): Promise<DownloadedOrder[]> {
    if (!isOfflineStorageAvailable()) return []
    const entries = await offlineOrders.all()
    return entries.sort((a, b) => a.orderId.localeCompare(b.orderId))
  },

  /** A OS está disponível offline? */
  async isDownloaded(orderId: string): Promise<boolean> {
    if (!isOfflineStorageAvailable()) return false
    return (await offlineOrders.get(orderId)) !== undefined
  },

  /** Pacote completo da OS baixada (ficha, histórico, checklist, conhecimento). */
  async getDownloaded(orderId: string): Promise<DownloadedOrder | undefined> {
    if (!isOfflineStorageAvailable()) return undefined
    return offlineOrders.get(orderId)
  },

  /** Remove uma OS baixada do aparelho. */
  async removeDownload(orderId: string): Promise<void> {
    await offlineOrders.remove(orderId)
  },

  /* ---------------------------------------------------------------- */
  /* Registros offline (fila de sincronização)                        */
  /* ---------------------------------------------------------------- */

  /**
   * Salva um registro de campo no aparelho (offline) e o enfileira para
   * sincronização. Não aplica nada agora — a fila resolve ao voltar o sinal.
   * Quando a OS mudou online depois do download, a versão do técnico prevalece
   * e o Gestor/Líder recebe o alerta "Conflito" no sino.
   */
  async saveOffline(
    orderId: string,
    kind: SyncItemKind,
    payload: Record<string, unknown>,
    photoFile?: File,
  ): Promise<SyncQueueItem> {
    const context = currentAccessContext()
    const item: SyncQueueItem = {
      id: `off-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      orderId,
      kind,
      payload,
      savedAt: nowIso(),
      savedBy: context.userName,
    }
    if (photoFile) {
      item.photoDataUrl = await fileToDataUrl(photoFile)
      await offlinePhotos.put({
        id: item.id,
        dataUrl: item.photoDataUrl,
        savedAt: item.savedAt,
      })
    }
    // Aceite assinado offline: a assinatura (dataURL) é grande e vai no payload
    // direto da fila — o IndexedDB aguenta, e o sync aplica via camada de
    // serviços (orderAcceptanceService), que também marca o entregável aceite.
    await offlineQueue.put(item)
    if (await willConflict(item)) {
      notifyConflictResolvedByTechnician(orderId, kind, context.userName)
    }
    return item
  },

  /** Itens pendentes de envio (lista no cabeçalho). */
  async listPending(): Promise<SyncQueueItem[]> {
    if (!isOfflineStorageAvailable()) return []
    const items = await offlineQueue.all()
    return items.sort((a, b) => a.savedAt.localeCompare(b.savedAt))
  },

  /** Contador de itens pendentes de envio (indicador no cabeçalho). */
  async pendingCount(): Promise<number> {
    if (!isOfflineStorageAvailable()) return 0
    return offlineQueue.count()
  },

  /** Limpa a fila sem aplicar (uso raro: item corrompido). */
  async discard(itemIds: string[]): Promise<void> {
    for (const id of itemIds) await offlineQueue.remove(id)
  },

  /**
   * Importação de relatório Plantec FEITA OFFLINE: monta o rascunho do RS no
   * aparelho (serviceReportService.buildImportDraft) e o enfileira no
   * IndexedDB. Nada é gravado na OS agora — a sincronização grava ao voltar
   * o sinal. Assinatura usada por OrderServiceReportSection.handleOfflineImport.
   */
  async queueOfflineReportImport(
    orderId: string,
    draft: ServiceReportModel,
  ): Promise<SyncQueueItem> {
    if (!isOfflineStorageAvailable()) {
      throw new Error('Este navegador não suporta armazenamento offline.')
    }
    const context = currentAccessContext()
    const item: SyncQueueItem = {
      id: `off-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
      orderId,
      kind: 'rs-import',
      payload: { report: cloneValue(draft) as unknown as Record<string, unknown> },
      savedAt: nowIso(),
      savedBy: context.userName,
    }
    await offlineQueue.put(item)
    if (await willConflict(item)) {
      notifyConflictResolvedByTechnician(orderId, item.kind, context.userName)
    }
    return item
  },

  /* ---------------------------------------------------------------- */
  /* Sincronização                                                    */
  /* ---------------------------------------------------------------- */

  /**
   * Sincroniza a fila inteira. Chamada ao abrir o app e ao voltar o sinal.
   * Em conflito (a OS mudou online depois do download), a versão do técnico
   * prevalece e o gestor é avisado pelo alertaService.
   */
  async syncAll(): Promise<{ synced: number; conflicts: number }> {
    return this.syncOrdered()
  },

  /**
   * Sincroniza a fila em ORDEM de criação (savedAt): check-in, checklist,
   * medições, fotos, relatório, laudos e aceite da mesma OS nessa ordem.
   * Envio real ao Skip Cloud via offlineSyncSender, com retry automático em
   * backoff por item (quem falha permanece na fila) e idempotência pelo
   * sync_log — nunca perde nem duplica item. `onProgress` entrega a contagem
   * ao vivo de pendentes após cada item (indicador do cabeçalho).
   */
  async syncOrdered(
    onProgress?: (pendingCount: number) => void,
  ): Promise<{ synced: number; conflicts: number }> {
    if (!isOnline()) return { synced: 0, conflicts: 0 }
    const { sendQueueItem, itemsInOrder } = await import('./offlineSyncSender')
    const items = itemsInOrder(await offlineQueue.all())
    let synced = 0
    let conflicts = 0
    for (const item of items) {
      try {
        const result = await sendQueueItem(item)
        if (result.done) {
          await offlineQueue.remove(item.id)
          synced += 1
          if (result.conflict) conflicts += 1
        }
      } catch {
        // Falha (transitória ou permanente): o item PERMANECE na fila para
        // nova tentativa no próximo ciclo — nunca é descartado.
      }
      onProgress?.(await offlineQueue.count())
    }
    if (synced > 0) {
      try {
        await offlineService.downloadWeekOrders()
      } catch {
        // Re-download é uma cortesia: falha não derruba a sincronização.
      }
    }
    return { synced, conflicts }
  },
}

/** Última data de evento do histórico da OS ('' quando não há eventos). */
function lastHistoryDateOf(order: ServiceOrder): string {
  const history = order.history ?? []
  return history.length ? String(history[history.length - 1]?.date ?? '') : ''
}

/**
 * Houve mudança na OS online depois do momento `sinceIso`? (critério de
 * conflito compartilhado por saveOffline e applySyncItem.)
 */
async function hasServerChangeSince(orderId: string, sinceIso: string): Promise<boolean> {
  const current = await orderService
    .list({})
    .then((orders) => orders.find((order) => order.id === orderId))
  if (!current) return false
  const lastHistoryDate = lastHistoryDateOf(current)
  return lastHistoryDate !== '' && lastHistoryDate.localeCompare(sinceIso, undefined) > 0
}

/**
 * Conflito iminente: a OS mudou online depois do momento em que o técnico
 * baixou (ou salvou) — vale para avisar já no saveOffline.
 */
async function willConflict(item: SyncQueueItem): Promise<boolean> {
  const downloaded = await offlineOrders.get(item.orderId)
  const sinceIso = downloaded?.downloadedAt ?? item.savedAt
  return hasServerChangeSince(item.orderId, sinceIso)
}

/**
 * Aplica um item da fila pela camada de serviços. Devolve true quando houve
 * conflito (a OS mudou online desde o download) — nesse caso a versão do
 * técnico prevalece e o gestor é avisado.
 */
async function applySyncItem(item: SyncQueueItem): Promise<boolean> {
  const current = await orderService
    .list({})
    .then((orders) => orders.find((order) => order.id === item.orderId))
  if (!current) throw new Error(`Ordem ${item.orderId} não encontrada para sincronizar.`)

  // Conflito: houve evento no histórico da OS posterior ao download.
  const downloaded = await offlineOrders.get(item.orderId)
  const downloadedAt = downloaded?.downloadedAt ?? item.savedAt
  const hasConflict = await hasServerChangeSince(item.orderId, downloadedAt)

  switch (item.kind) {
    case 'checkin':
      // Check-in = registro de execução de campo (mesma chamada do online).
      await orderService.registerExecution(item.orderId, item.savedBy)
      break
    case 'checklist': {
      // Passo concluído no aparelho entra no order.checklistDone da OS
      // (pré-requisito do "Enviar para conferência").
      const stepId = String(item.payload.stepId ?? '')
      if (!stepId) throw new Error('Registro de checklist sem passo identificado.')
      await orderDeliverablesService.recordChecklistStep(item.orderId, stepId)
      if (item.payload.photoName || item.payload.measurement) {
        // Foto/medição do passo viram evidência do relatório de serviço.
        await attachIfKnown(
          item,
          'relatorio',
          String(item.payload.photoName ?? 'Evidência do passo'),
        )
      }
      break
    }
    case 'medicao':
      // Medição avulsa é evidência do relatório de serviço.
      await attachIfKnown(item, 'relatorio', String(item.payload.measurement ?? 'Medição'))
      break
    case 'relatorio':
    case 'laudo': {
      // Entregáveis: relatório é chave fixa; o laudo cai no item do sensor
      // correspondente (laudo:<assetId>) quando conhecido.
      let targetId: string = item.kind
      if (item.kind === 'laudo') {
        targetId = (await laudoItemIdFor(item.orderId)) ?? 'laudo:geral'
      }
      const evidence = String(item.payload.fileName ?? item.payload.text ?? '')
      await attachIfKnown(item, targetId, evidence)
      break
    }
    case 'aceite': {
      // Aceite assinado offline: registra o aceite completo (data, hora,
      // localização, assinatura, ressalvas) pela camada de serviços — que
      // também marca o entregável "aceite" como anexado e cria a pendência
      // quando houver ressalva. E-mail não se aplica offline (sem envio).
      const method = String(item.payload.method ?? 'assinatura')
      await orderAcceptanceService.registerAcceptance(
        item.orderId,
        {
          method: method === 'email' ? 'email' : 'assinatura',
          considerations: item.payload.considerations
            ? String(item.payload.considerations)
            : undefined,
          signerName: item.payload.signerName ? String(item.payload.signerName) : undefined,
          signerRole: item.payload.signerRole ? String(item.payload.signerRole) : undefined,
          signatureDataUrl: item.payload.signatureDataUrl
            ? String(item.payload.signatureDataUrl)
            : undefined,
          reservations: item.payload.reservations ? String(item.payload.reservations) : undefined,
          emailReason: item.payload.emailReason ? String(item.payload.emailReason) : undefined,
          recipientEmail: item.payload.recipientEmail
            ? String(item.payload.recipientEmail)
            : undefined,
          capturedAt: item.savedAt,
          latitude: typeof item.payload.latitude === 'number' ? item.payload.latitude : undefined,
          longitude:
            typeof item.payload.longitude === 'number' ? item.payload.longitude : undefined,
          documentVersion: item.payload.documentVersion
            ? String(item.payload.documentVersion)
            : undefined,
        } satisfies AcceptanceInput,
        item.savedBy,
      )
      // O aceite sincronizado anexa o entregável "aceite" (como relatório/laudo).
      await attachIfKnown(item, 'aceite', 'Aceite do cliente assinado')
      break
    }
    case 'foto': {
      // Fotos viram evidência anexada ao relatório (photoId guardado offline).
      await attachIfKnown(item, 'relatorio', String(item.payload.photoName ?? 'Foto'))
      break
    }
    case 'rs-import': {
      // Rascunho do RS importado offline do Plantec: grava na OS pela camada
      // de serviços (applyOfflineDraft), que preserva um RS já confirmado e
      // recalcula o cabeçalho da OS. Conflito segue a regra geral: a versão
      // do técnico prevalece e o alerta vai ao Gestor/Líder (abaixo).
      const report = item.payload.report as ServiceReportModel
      if (!report?.journal) throw new Error('RS importado offline sem conteúdo válido.')
      await serviceReportService.applyOfflineDraft(item.orderId, report, item.savedBy)
      break
    }
    default:
      throw new Error(`Tipo de item offline desconhecido: ${String(item.kind)}`)
  }

  if (hasConflict) {
    notifyConflictResolvedByTechnician(item.orderId, item.kind, item.savedBy)
  }
  return hasConflict
}

/**
 * Anexa o entregável `itemId` na OS do item da fila, quando o entregável
 * existe na OS (attachItem da camada de serviços). Erros de validação do
 * próprio entregável (ex.: já validado) não derrubam a sincronização.
 */
async function attachIfKnown(item: SyncQueueItem, itemId: string, fileName: string): Promise<void> {
  const known = await orderDeliverablesService
    .listItems(item.orderId)
    .then((items) => items.find((entry) => entry.id === itemId))
  if (!known) return
  try {
    await orderDeliverablesService.attachItem(
      item.orderId,
      itemId,
      fileName || `${SYNC_KIND_LABELS[item.kind]}`,
    )
  } catch {
    // Já anexado/validado: mantém como está, sem falhar a fila.
  }
}

/**
 * ID do entregável de laudo para a OS: um por sensor calibrado
 * (laudo:<assetId>); 'laudo:geral' quando não há sensor específico.
 */
async function laudoItemIdFor(orderId: string): Promise<string | null> {
  const items = await orderDeliverablesService.listItems(orderId)
  const laudo = items.find((item) => item.id.startsWith('laudo:'))
  return laudo?.id ?? null
}
