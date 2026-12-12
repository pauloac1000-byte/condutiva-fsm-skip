/**
 * Envio dos itens da fila offline ao Skip Cloud (PocketBase).
 *
 * Separado do offlineService para manter os arquivos pequenos e as
 * responsabilidades claras: AQUI só vive a parte que fala com o backend
 * (collections sync_log e offline_media) e a aplicação do conteúdo na camada
 * de serviços (orderService, orderDeliverablesService, orderAcceptanceService,
 * serviceReportService) — o offlineService.syncOrdered decide quando chamar
 * (ao abrir o app, ao voltar o sinal, na varredura automática).
 *
 * O modelo do RS viaja no payload do item (`rs-import`); o tipo vive no
 * serviceReport, que já o exporta — nada aqui depende de dados de exemplo.
 *
 * Garantias exigidas pela fila:
 * - ORDEM: itens aplicados em ordem de criação (savedAt) — quem ordena é o
 *   offlineService.syncOrdered; o aceite da mesma OS vai depois do
 *   relatório/checklist que o precede na fila.
 * - RETRY: falha transitória (rede/5xx/429) lança SyncRetryError; o chamador
 *   mantém o item na fila e agenda nova tentativa com backoff. Falha
 *   permanente também permanece na fila e não trava os itens seguintes.
 * - IDEMPOTÊNCIA: id do item da fila é a chave no `sync_log` (índice único
 *   orderId+itemId) — POST repetido (rede caiu depois do POST, reenvio de
 *   duas abas) é rejeitado e tratado como "já enviado", sem duplicar evento
 *   na OS. Foto/assinatura/PDF idem na collection `offline_media`.
 * - CONFLITO: NÃO sobrescreve. A OS mudou online depois do download → o item
 *   não é aplicado; as DUAS versões (servidor e técnico) ficam guardadas no
 *   IndexedDB (offlineConflictStore), a OS fica marcada "Conflito a revisar"
 *   e o LÍDER TÉCNICO é avisado (alerta local + aviso persistido no sync_log,
 *   de onde o alertService deriva os alertas ao recarregar o app).
 */

import pb from '@/lib/pocketbase/client'

import { SYNC_KIND_LABELS, offlineOrders, type SyncQueueItem } from './offlineDb'
import { offlineConflicts } from './offlineConflictStore'
import { orderService } from './orderService'
import { serviceReportService } from './serviceReport'
import { orderDeliverablesService } from './orderDeliverables'
import { orderAcceptanceService, type AcceptanceInput } from './orderAcceptance'
import { notifyConflictPendingLeader } from './alertService'
import { currentAccessContext } from './accessControl'
import type { ServiceReportModel } from './serviceReport'

/* ------------------------------------------------------------------ */
/* Utilitários                                                         */
/* ------------------------------------------------------------------ */

/** Erro de envio transitório: o item fica na fila e terá nova tentativa. */
export class SyncRetryError extends Error {}

const RETRYABLE_STATUS = new Set([0, 408, 425, 429, 500, 502, 503, 504])

function statusOf(error: unknown): number {
  if (typeof error === 'object' && error !== null && 'status' in error) {
    const value = (error as { status?: number }).status
    if (typeof value === 'number') return value
  }
  return error instanceof Error && /failed to fetch|networkerror|load failed/i.test(error.message)
    ? 0
    : 500
}

/** Erro que merece nova tentativa (rede instável, 5xx, rate limit)? */
function isRetryableError(error: unknown): boolean {
  return RETRYABLE_STATUS.has(statusOf(error))
}

/** 400 do PocketBase por índice único (sync_log / offline_media) = já enviado. */
function isUniqueViolation(error: unknown): boolean {
  const message = error instanceof Error ? error.message : ''
  return (
    statusOf(error) === 400 &&
    /unique|duplicat|constraint|idx_sync_log|idx_offline_media|already exists/i.test(message)
  )
}

export interface AttemptResult {
  /** Item pode sair da fila (enviado agora, já registrado antes ou em conflito). */
  done: boolean
  /** Conflito de versão: as duas versões foram guardadas e o Líder avisado. */
  conflict: boolean
}

export const ITEM_DONE: AttemptResult = { done: true, conflict: false }

/* ------------------------------------------------------------------ */
/* Conflito de versão                                                  */
/* ------------------------------------------------------------------ */

function lastHistoryDateOf(order: { history?: Array<{ date?: string }> }): string {
  const history = order.history ?? []
  return history.length ? String(history[history.length - 1]?.date ?? '') : ''
}

/**
 * A OS mudou no servidor depois do momento `sinceIso`? (evento no histórico
 * posterior ao download — mesmo critério de conflito do saveOffline.)
 */
export async function hasServerChangeSince(orderId: string, sinceIso: string): Promise<boolean> {
  const current = await orderService
    .list({})
    .then((orders) => orders.find((order) => order.id === orderId))
  if (!current) return false
  const lastHistoryDate = lastHistoryDateOf(current)
  return lastHistoryDate !== '' && lastHistoryDate.localeCompare(sinceIso, undefined) > 0
}

/* ------------------------------------------------------------------ */
/* Arquivos (fotos / assinaturas / PDFs)                               */
/* ------------------------------------------------------------------ */

const MIME_BY_SIGNATURE: Array<[string, string]> = [
  ['/9j/', 'image/jpeg'],
  ['iVBORw0KGgo', 'image/png'],
  ['UklGR', 'image/webp'],
  ['JVBERi0', 'application/pdf'],
]

function mimeOfDataUrl(dataUrl: string): string {
  const header = /^data:([^;,]+)[;,]/.exec(dataUrl)?.[1]
  if (header) return header
  const bare = dataUrl.replace(/^data:[^,]*,/, '')
  const match = MIME_BY_SIGNATURE.find(([signature]) => bare.startsWith(signature))
  return match?.[1] ?? 'image/jpeg'
}

function dataUrlToBlob(dataUrl: string): Blob {
  const base64 = dataUrl.replace(/^data:[^,]*,/, '')
  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index)
  }
  return new Blob([bytes], { type: mimeOfDataUrl(dataUrl) })
}

/** Primeiro dataURL de mídia do item (foto, assinatura ou PDF), se houver. */
function firstMediaDataUrl(item: SyncQueueItem): string {
  const candidates = [
    item.photoDataUrl ?? '',
    typeof item.payload.signatureDataUrl === 'string' ? item.payload.signatureDataUrl : '',
    typeof item.payload.documentPdf === 'string' ? item.payload.documentPdf : '',
  ]
  return candidates.find((value) => value.startsWith('data:')) ?? ''
}

/**
 * Envia o arquivo do item (foto, assinatura ou PDF em dataURL) para a
 * collection `offline_media`. 400 por índice único em `itemId` = o arquivo
 * já está lá (idempotência do reenvio). Sem dataURL não há nada a fazer.
 */
async function uploadItemMedia(item: SyncQueueItem): Promise<void> {
  const dataUrl = firstMediaDataUrl(item)
  if (!dataUrl) return

  const mime = mimeOfDataUrl(dataUrl)
  const extension = mime.split('/')[1]?.replace('jpeg', 'jpg') ?? 'jpg'
  try {
    await pb.collection('offline_media').create({
      orderId: item.orderId,
      itemId: item.id,
      kind: item.kind,
      savedBy: item.savedBy,
      file: new File([dataUrlToBlob(dataUrl)], `${item.id}.${extension}`, { type: mime }),
    })
  } catch (error) {
    if (isUniqueViolation(error)) return // já tinha enviado este arquivo
    if (isRetryableError(error)) throw new SyncRetryError('Upload do arquivo falhou.')
    throw error
  }
}

/* ------------------------------------------------------------------ */
/* Log de sincronização (idempotência)                                 */
/* ------------------------------------------------------------------ */

/** Já existe registro deste item no sync_log? (404 = ainda não.) */
async function syncLogHas(item: SyncQueueItem): Promise<boolean> {
  try {
    await pb
      .collection('sync_log')
      .getFirstListItem(`orderId = "${item.orderId}" && itemId = "${item.id}"`)
    return true
  } catch (error) {
    if (statusOf(error) === 404) return false
    throw new SyncRetryError('Não foi possível verificar o log de sincronização.')
  }
}

/**
 * Registra o item como enviado. 400 por índice único = outro envio (ou outra
 * aba) já registrou este item: tratamos como sucesso — nunca duplica.
 * `conflict = true` marca que o item NÃO foi aplicado: as duas versões estão
 * guardadas no aparelho e o Líder Técnico foi avisado (é deste registro que
 * o alertService deriva os avisos persistidos de conflito ao recarregar).
 */
async function recordSyncLog(item: SyncQueueItem, conflict: boolean): Promise<boolean> {
  try {
    await pb.collection('sync_log').create({
      orderId: item.orderId,
      itemId: item.id,
      kind: item.kind,
      savedBy: item.savedBy,
      conflict,
      syncedAt: new Date().toISOString(),
    })
    return true // primeiro registro deste item
  } catch (error) {
    if (isUniqueViolation(error)) return false // já estava registrado
    throw error
  }
}

/* ------------------------------------------------------------------ */
/* Aplicação de um item                                                */
/* ------------------------------------------------------------------ */

/**
 * ID do entregável de laudo da OS: um por sensor calibrado (laudo:<assetId>);
 * 'laudo:geral' quando não há sensor específico.
 */
async function laudoItemIdFor(orderId: string): Promise<string> {
  const items = await orderDeliverablesService.listItems(orderId)
  const laudo = items.find((entry) => entry.id.startsWith('laudo:'))
  return laudo?.id ?? 'laudo:geral'
}

/**
 * Anexa o entregável `itemId` na OS quando ele existe lá. Erro de validação
 * do próprio entregável (ex.: já anexado/validado) não derruba a fila.
 */
async function attachIfKnown(item: SyncQueueItem, itemId: string, fileName: string): Promise<void> {
  const known = await orderDeliverablesService
    .listItems(item.orderId)
    .then((entries) => entries.find((entry) => entry.id === itemId))
  if (!known) return
  try {
    await orderDeliverablesService.attachItem(
      item.orderId,
      itemId,
      fileName || SYNC_KIND_LABELS[item.kind],
    )
  } catch {
    // Já anexado/validado: mantém como está, sem falhar a fila.
  }
}

/**
 * Aplica o conteúdo do item na camada de serviços — o MESMO destino que a
 * versão online usaria (nenhum fluxo novo de OS é criado aqui). Chamado SÓ
 * quando o item ainda não tem registro no sync_log.
 */
async function applyItemContent(item: SyncQueueItem): Promise<void> {
  switch (item.kind) {
    case 'checkin':
      // Check-in = registro de execução de campo (mesma chamada do online).
      await orderService.registerExecution(item.orderId, item.savedBy)
      break
    case 'checklist': {
      // Passo concluído no aparelho entra no order.checklistDone da OS.
      const stepId = String(item.payload.stepId ?? '')
      if (!stepId) throw new SyncRetryError('Registro de checklist sem passo identificado.')
      await orderDeliverablesService.recordChecklistStep(item.orderId, stepId)
      if (item.payload.photoName || item.payload.measurement) {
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
      const targetId = item.kind === 'laudo' ? await laudoItemIdFor(item.orderId) : item.kind
      const evidence = String(item.payload.fileName ?? item.payload.text ?? '')
      await attachIfKnown(item, targetId, evidence)
      break
    }
    case 'aceite': {
      // Aceite assinado offline: registra o aceite completo pela camada de
      // serviços, que também marca o entregável e cria pendência com ressalva.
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
      await attachIfKnown(item, 'aceite', 'Aceite do cliente assinado')
      break
    }
    case 'foto':
      // Foto vira evidência anexada ao relatório.
      await attachIfKnown(item, 'relatorio', String(item.payload.photoName ?? 'Foto'))
      break
    case 'rs-import': {
      // Rascunho do RS Plantec importado offline: grava na OS pela camada de
      // serviços (preserva RS já confirmado e recalcula o cabeçalho).
      const report = item.payload.report as ServiceReportModel | undefined
      if (!report?.journal) throw new SyncRetryError('RS importado offline sem conteúdo válido.')
      await serviceReportService.applyOfflineDraft(item.orderId, report, item.savedBy)
      break
    }
    default:
      throw new Error(`Tipo de item offline desconhecido: ${String(item.kind)}`)
  }
}

/* ------------------------------------------------------------------ */
/* Envio de UM item                                                    */
/* ------------------------------------------------------------------ */

/**
 * Envia UM item da fila ao Skip Cloud, na ordem:
 * 1. arquivo (quando o item tem foto/assinatura/PDF) → `offline_media`;
 * 2. conteúdo na camada de serviços (status/checklist/relatório/aceite…);
 * 3. registro em `sync_log` (idempotência do item inteiro).
 *
 * Item já registrado no sync_log NÃO é re-aplicado — a rede pode ter caído
 * depois do POST do log na tentativa anterior (nunca duplica).
 */
export async function sendQueueItem(item: SyncQueueItem): Promise<AttemptResult> {
  if (await syncLogHas(item)) return ITEM_DONE

  // Conflito de versão ANTES de aplicar qualquer coisa: a OS mudou no
  // servidor depois do download/salvamento. NADA é sobrescrito — o conteúdo
  // do técnico fica guardado com a versão do servidor e o item sai da fila
  // sem aplicar (não retenta: os dados estão guardados no store de conflitos).
  const downloaded = await offlineOrders.get(item.orderId)
  const sinceIso = downloaded?.downloadedAt ?? item.savedAt
  if (await hasServerChangeSince(item.orderId, sinceIso)) {
    await registerConflict(item)
    return { done: true, conflict: true }
  }

  await uploadItemMedia(item)

  try {
    await applyItemContent(item)
  } catch (error) {
    if (isRetryableError(error)) throw new SyncRetryError('Envio falhou; tentar de novo.')
    throw error // erro permanente — o chamador mantém o item na fila
  }

  try {
    await recordSyncLog(item, false)
  } catch {
    // Log falhou (rede): não derruba o item — o próximo ciclo registra;
    // enquanto isso `syncLogHas` cobre o reenvio.
  }

  return { done: true, conflict: false }
}

/**
 * Registra o conflito SEM aplicar o item: guarda as duas versões no
 * IndexedDB (a do servidor, como está agora, e a do técnico, do payload da
 * fila), marca a OS "Conflito a revisar" e avisa o Líder Técnico. O aviso
 * persiste no `sync_log` (conflict = true) — o alertService deriva dele os
 * alertas ao recarregar o app. Falha de rede no log NÃO perde os dados: o
 * conflito já está guardado localmente; o aviso local da sessão cobre.
 */
async function registerConflict(item: SyncQueueItem): Promise<void> {
  const serverOrder = await orderService
    .list({})
    .then((orders) => orders.find((order) => order.id === item.orderId))
  const media = item.photoDataUrl ? { photoDataUrl: item.photoDataUrl } : {}
  await offlineConflicts.put({
    id: `${item.orderId}::${item.id}`,
    orderId: item.orderId,
    itemId: item.id,
    kind: item.kind,
    serverVersion: (serverOrder ?? {}) as unknown as Record<string, unknown>,
    technicianVersion: { payload: item.payload, ...media },
    savedAt: item.savedAt,
    savedBy: item.savedBy,
    detectedAt: new Date().toISOString(),
    leaderNotified: true,
  })
  notifyConflictPendingLeader(item.orderId, item.kind, item.savedBy)
  try {
    await recordSyncLog(item, true)
  } catch {
    // Log falhou (rede): os dados estão guardados no store local; o aviso
    // persistido entra no próximo ciclo (idempotente pelo sync_log).
  }
}

/** Quem está logado agora (contexto da sincronização). */
export function syncContextUser(): string {
  try {
    return currentAccessContext()?.userName ?? ''
  } catch {
    return ''
  }
}

/** Cópia da fila em ordem de criação (savedAt) — nunca ordena o original. */
export function itemsInOrder(items: SyncQueueItem[]): SyncQueueItem[] {
  return [...items].sort((a, b) => a.savedAt.localeCompare(b.savedAt))
}
