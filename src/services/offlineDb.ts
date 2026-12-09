/**
 * Wrapper próprio de IndexedDB (sem dependência nova).
 *
 * Bancos usados pelo modo offline:
 * - "condutiva-fsm"  → store "ordens-baixadas" (pacote da OS baixada)
 *                      store "fila-sync"      (itens pendentes de envio)
 * - "condutiva-fsm-media" → store "fotos" (blobs das fotos anexadas offline)
 */

const DB_NAME = 'condutiva-fsm'
const DB_VERSION = 1
const STORE_ORDERS = 'ordens-baixadas'
const STORE_QUEUE = 'fila-sync'

/**
 * Rótulos pt-BR dos tipos de item da fila. Vive aqui (e não no offlineService)
 * porque o alertService lê estes rótulos e o offlineService importa o
 * alertService — manter em offlineDb quebra o ciclo de importação.
 */
export const SYNC_KIND_LABELS: Record<SyncItemKind, string> = {
  checkin: 'Check-in',
  checklist: 'Checklist',
  medicao: 'Medição',
  foto: 'Foto',
  laudo: 'Laudo',
  relatorio: 'Relatório',
  aceite: 'Aceite do cliente',
  'rs-import': 'RS importado (Plantec)',
}

const MEDIA_DB_NAME = 'condutiva-fsm-media'
const MEDIA_STORE = 'fotos'

let dbPromise: Promise<IDBDatabase> | null = null
let mediaDbPromise: Promise<IDBDatabase> | null = null

function openDatabase(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(STORE_ORDERS)) {
        db.createObjectStore(STORE_ORDERS, { keyPath: 'orderId' })
      }
      if (!db.objectStoreNames.contains(STORE_QUEUE)) {
        db.createObjectStore(STORE_QUEUE, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => {
      dbPromise = null
      reject(request.error ?? new Error('Não foi possível abrir o armazenamento offline.'))
    }
  })
  return dbPromise
}

function openMediaDatabase(): Promise<IDBDatabase> {
  if (mediaDbPromise) return mediaDbPromise
  mediaDbPromise = new Promise((resolve, reject) => {
    const request = indexedDB.open(MEDIA_DB_NAME, 1)
    request.onupgradeneeded = () => {
      const db = request.result
      if (!db.objectStoreNames.contains(MEDIA_STORE)) {
        db.createObjectStore(MEDIA_STORE, { keyPath: 'id' })
      }
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => {
      mediaDbPromise = null
      reject(request.error ?? new Error('Não foi possível abrir o armazenamento de fotos.'))
    }
  })
  return mediaDbPromise
}

function requestToPromise<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Falha no armazenamento offline.'))
  })
}

function withStore<T>(
  storeName: string,
  mode: IDBTransactionMode,
  run: (store: IDBObjectStore) => IDBRequest<T>,
  db: Promise<IDBDatabase> = openDatabase(),
): Promise<T> {
  return db.then(
    (database) =>
      new Promise<T>((resolve, reject) => {
        const tx = database.transaction(storeName, mode)
        const request = run(tx.objectStore(storeName))
        requestToPromise(request).then(resolve, reject)
      }),
  )
}

/* ------------------------------------------------------------------ */
/* Pacote da OS baixada                                                */
/* ------------------------------------------------------------------ */

export interface DownloadedOrder {
  orderId: string
  order: Record<string, unknown>
  asset?: Record<string, unknown> | null
  history: Array<Record<string, unknown>>
  checklist: Array<Record<string, unknown>>
  knowledge: Array<Record<string, unknown>>
  client?: Record<string, unknown> | null
  plant?: Record<string, unknown> | null
  /** Momento do download (ISO). */
  downloadedAt: string
  /** Quem baixou (nome do usuário). */
  downloadedBy: string
}

export const offlineOrders = {
  async put(entry: DownloadedOrder): Promise<void> {
    await withStore(STORE_ORDERS, 'readwrite', (store) => store.put(entry))
  },
  async get(orderId: string): Promise<DownloadedOrder | undefined> {
    return withStore(STORE_ORDERS, 'readonly', (store) => store.get(orderId))
  },
  async all(): Promise<DownloadedOrder[]> {
    return withStore(STORE_ORDERS, 'readonly', (store) => store.getAll())
  },
  async count(): Promise<number> {
    return withStore(STORE_ORDERS, 'readonly', (store) => store.count())
  },
  async remove(orderId: string): Promise<void> {
    await withStore(STORE_ORDERS, 'readwrite', (store) => store.delete(orderId))
  },
}

/* ------------------------------------------------------------------ */
/* Fila de sincronização                                               */
/* ------------------------------------------------------------------ */

/** Tipos de item que o técnico pode gravar offline. */
export type SyncItemKind =
  | 'checkin'
  | 'checklist'
  | 'medicao'
  | 'foto'
  | 'laudo'
  | 'relatorio'
  | 'aceite'
  | 'rs-import'

export interface SyncQueueItem {
  id: string
  orderId: string
  kind: SyncItemKind
  /** Payload do item, pronto para a camada de serviços. */
  payload: Record<string, unknown>
  /** DataURL da foto (quando kind === 'foto'). */
  photoDataUrl?: string
  /** Momento em que o técnico salvou offline (ISO). */
  savedAt: string
  savedBy: string
}

export const offlineQueue = {
  async put(item: SyncQueueItem): Promise<void> {
    await withStore(STORE_QUEUE, 'readwrite', (store) => store.put(item))
  },
  async all(): Promise<SyncQueueItem[]> {
    return withStore(STORE_QUEUE, 'readonly', (store) => store.getAll())
  },
  async count(): Promise<number> {
    return withStore(STORE_QUEUE, 'readonly', (store) => store.count())
  },
  async remove(id: string): Promise<void> {
    await withStore(STORE_QUEUE, 'readwrite', (store) => store.delete(id))
  },
}

/** Alias curto usado pelo sincronizador (fila inteira, sem ordem garantida). */
export const offlineQueueList = offlineQueue.all
export const offlineQueueRemove = offlineQueue.remove

/* ------------------------------------------------------------------ */
/* Fotos (blob → dataURL)                                              */
/* ------------------------------------------------------------------ */

export interface StoredPhoto {
  id: string
  /** DataURL da imagem (renderizável direto em <img src>). */
  dataUrl: string
  savedAt: string
}

export const offlinePhotos = {
  async put(photo: StoredPhoto): Promise<void> {
    await withStore(MEDIA_STORE, 'readwrite', (store) => store.put(photo), openMediaDatabase())
  },
  async get(id: string): Promise<StoredPhoto | undefined> {
    return withStore(MEDIA_STORE, 'readonly', (store) => store.get(id), openMediaDatabase())
  },
}

/** Converte um arquivo de imagem em dataURL (para guardar no IndexedDB). */
export function fileToDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('Não foi possível ler a foto.'))
    reader.readAsDataURL(file)
  })
}

/** Indica se o armazenamento offline está disponível neste navegador. */
export function isOfflineStorageAvailable(): boolean {
  return typeof indexedDB !== 'undefined'
}
