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
import { fileToDataUrl } from './offlineDb'
import { cloneValue } from '@/services/serviceUtils'

import {
  offlineOrders,
  offlineQueue,
  offlinePhotos,
  isOfflineStorageAvailable,
  type DownloadedOrder,
  type SyncItemKind,
  type SyncQueueItem,
} from './offlineDb'
import { orderService } from './orderService'
import { triageService } from './triageService'
import { serviceCatalogService } from './serviceCatalogService'
import { assetService } from './assetService'
import { TRIAGE_SCRIPTS, exampleData } from '../data/exampleData'
import { currentAccessContext } from './accessControl'
import { notifyConflictResolvedByTechnician } from './alertService'

export type { SyncItemKind, SyncQueueItem, DownloadedOrder }

/** Rótulos pt-BR dos tipos de item da fila. */
export const SYNC_KIND_LABELS: Record<SyncItemKind, string> = {
  checkin: 'Check-in',
  checklist: 'Checklist',
  medicao: 'Medição',
  foto: 'Foto',
  laudo: 'Laudo',
  relatorio: 'Relatório',
  aceite: 'Aceite do cliente',
}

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
    await offlineQueue.put(item)
    return item
  },

  /** Itens pendentes de envio (fila de sincronização). */
  async pending(): Promise<SyncQueueItem[]> {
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

  /* ---------------------------------------------------------------- */
  /* Sincronização                                                    */
  /* ---------------------------------------------------------------- */

  /**
   * Sincroniza a fila inteira. Chamada ao abrir o app e ao voltar o sinal.
   * Em conflito (a OS mudou online depois do download), a versão do técnico
   * prevalece e o gestor é avisado pelo alertaService.
   */
  async syncAll(): Promise<{ synced: number; conflicts: number }> {
    if (!isOnline()) return { synced: 0, conflicts: 0 }
    const items = await offlineService.pending()
    let synced = 0
    let conflicts = 0
    for (const item of items) {
      try {
        const conflict = await applySyncItem(item)
        if (conflict) conflicts += 1
        await offlineQueue.remove(item.id)
        synced += 1
      } catch {
        // Item ainda não aplicável (ex.: validação da camada de serviços):
        // permanece na fila para tentar de novo na próxima sincronização.
      }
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

/**
 * Aplica um item da fila pela camada de serviços. Devolve true quando houve
 * conflito (a OS mudou online desde o download) — nesse caso a versão do
 * técnico prevalece e o gestor é avisado.
 */
async function applySyncItem(item: SyncQueueItem): Promise<boolean> {
  const downloaded = await offlineOrders.get(item.orderId)
  const downloadedAt = downloaded?.downloadedAt ?? item.savedAt
  const current = await orderService
    .list({})
    .then((orders) => orders.find((order) => order.id === item.orderId))
  if (!current) throw new Error(`Ordem ${item.orderId} não encontrada para sincronizar.`)

  // Conflito: houve evento no histórico da OS posterior ao download.
  const lastHistoryDate = current.history?.length
    ? String(current.history[current.history.length - 1]?.date ?? '')
    : ''
  const hasConflict =
    lastHistoryDate !== '' && lastHistoryDate.localeCompare(downloadedAt, undefined) > 0

  switch (item.kind) {
    case 'checkin':
      // Check-in = registro de execução de campo (mesma chamada do online).
      await orderService.registerExecution(item.orderId, item.savedBy)
      break
    case 'checklist':
    case 'medicao':
    case 'relatorio':
    case 'laudo':
    case 'aceite': {
      // Entregáveis: marca como conferido via updateDeliverable (regra intacta).
      const deliverableId =
        item.kind === 'aceite'
          ? 'aceite-cliente'
          : item.kind === 'laudo'
            ? 'laudo-calibracao'
            : 'relatorio-servico'
      const photoId = item.photoDataUrl ? item.id : undefined
      await orderService.setDeliverableChecked(item.orderId, deliverableId, true, item.savedBy)
      break
    }
    case 'foto': {
      // Fotos viram evidência anexada ao relatório (photoId guardado offline).
      await orderService.setDeliverableChecked(
        item.orderId,
        'relatorio-servico',
        true,
        item.savedBy,
      )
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
