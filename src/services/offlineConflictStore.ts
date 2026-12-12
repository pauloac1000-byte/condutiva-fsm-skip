/**
 * Store de conflitos de sincronização offline (IndexedDB).
 *
 * Quando um item da fila conflita com a versão do servidor (a OS mudou
 * online depois do download), NADA é sobrescrito: as duas versões ficam
 * guardadas aqui — a do servidor (como estava) e a do técnico (o payload
 * gravado offline) — e a OS fica marcada ("Conflito a revisar") até o
 * Líder Técnico resolver. O item da fila é encerrado sem perder dados.
 *
 * Banco próprio ("condutiva-fsm-conflict", store "conflitos"): isolado do
 * banco da fila ("condutiva-fsm") e das mídias, para nunca tocar a fila
 * offline existente.
 */

const CONFLICT_DB_NAME = 'condutiva-fsm-conflict'
const CONFLICT_STORE = 'conflitos'

let conflictDbPromise: Promise<IDBDatabase> | null = null

function openConflictDatabase(): Promise<IDBDatabase> {
  if (conflictDbPromise) return conflictDbPromise
  conflictDbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(CONFLICT_DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(CONFLICT_STORE)) {
        db.createObjectStore(CONFLICT_STORE, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => {
      conflictDbPromise = null
      reject(request.error ?? new Error('Não foi possível abrir o armazenamento de conflitos.'))
    }
  })
  return conflictDbPromise
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Falha no armazenamento offline.'))
  })
}

function withStore<T>(
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  return openConflictDatabase().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const tx = db.transaction(CONFLICT_STORE, mode)
        const request = run(tx.objectStore(CONFLICT_STORE))
        requestToPromise(request).then(resolve, reject)
      }),
  )
}

/** Versões guardadas quando um item da fila conflita com o servidor. */
export interface OfflineConflict {
  /** Id estável: orderId + itemId da fila (não duplica no reenvio). */
  id: string
  orderId: string
  itemId: string
  /** Tipo do item da fila (checklist, aceite, foto…). */
  kind: string
  /** Versão do SERVIDOR da OS no momento do conflito. */
  serverVersion: Record<string, unknown>
  /** Versão do TÉCNICO gravada offline (payload da fila + mídia). */
  technicianVersion: Record<string, unknown>
  /** Momento em que o técnico gravou offline (ISO). */
  savedAt: string
  /** Quem gravou offline. */
  savedBy: string
  /** Momento em que o conflito foi registrado (ISO). */
  detectedAt: string
  /** Líder Técnico já foi avisado? (aviso persiste no sync_log do backend). */
  leaderNotified: boolean
}

export const offlineConflicts = {
  /** Guarda (ou atualiza, mesmo id) um conflito com as duas versões. */
  async put(conflict: OfflineConflict): Promise<void> {
    await withStore('readwrite', (store) => store.put(conflict))
  },
  async get(id: string): Promise<OfflineConflict | undefined> {
    return withStore('readonly', (store) => store.get(id))
  },
  async all(): Promise<OfflineConflict[]> {
    return withStore('readonly', (store) => store.getAll())
  },
  /** Conflitos ainda não resolvidos de uma OS (a fila do técnico pode ter mais de um). */
  async byOrder(orderId: string): Promise<OfflineConflict[]> {
    const all = await withStore('readonly', (store) => store.getAll())
    return all.filter((conflict) => conflict.orderId === orderId)
  },
  /** Contagem de conflitos não resolvidos por OS (para a marcação na lista). */
  async countByOrder(): Promise<Map<string, number>> {
    const all = await withStore('readonly', (store) => store.getAll())
    const counts = new Map<string, number>()
    for (const conflict of all) {
      counts.set(conflict.orderId, (counts.get(conflict.orderId) ?? 0) + 1)
    }
    return counts
  },
  async remove(id: string): Promise<void> {
    await withStore('readwrite', (store) => store.delete(id))
  },
}

export function isConflictStorageAvailable(): boolean {
  return typeof indexedDB !== 'undefined'
}
