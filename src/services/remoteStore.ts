import pb from '@/lib/pocketbase/client'
import { cloneValue } from '@/services/serviceUtils'

/**
 * Infraestrutura da camada remota (PocketBase no Skip Cloud): cada coleção do
 * negócio ganha um RemoteCollection que busca os registros do banco, guarda um
 * cache em localStorage (leitura offline) e grava direto no PocketBase quando
 * há conexão. As telas continuam consumindo os serviços — a troca é só na
 * camada de dados.
 */

/** Falha de leitura/escrita na camada remota, com mensagem clara ao usuário. */
export class RemoteDataError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'RemoteDataError'
  }
}

/** Verdadeiro quando o erro representa queda de rede (sem resposta do servidor). */
export function isOfflineError(error: unknown): boolean {
  if (!window.navigator.onLine) return true
  const status = (error as { status?: number } | null)?.status
  return status === 0
}

/** Converte um erro do PocketBase em mensagem clara (rede, validação ou servidor). */
export function toRemoteError(error: unknown, fallback: string): RemoteDataError {
  if (isOfflineError(error)) {
    return new RemoteDataError(
      'Sem conexão com o servidor. Verifique sua internet e tente novamente — os dados em leitura continuam disponíveis offline.',
    )
  }
  const status = (error as { status?: number } | null)?.status
  const data = (error as { response?: { data?: Record<string, unknown> } } | null)?.response?.data
  if (status === 400 && data) {
    const unique = Object.values(data).some(
      (field) => (field as { code?: string } | null)?.code === 'validation_not_unique',
    )
    if (unique) {
      return new RemoteDataError('Registro duplicado: já existe um cadastro com este valor único.')
    }
    return new RemoteDataError('Não foi possível salvar: verifique os campos e tente novamente.')
  }
  if (status === 404) return new RemoteDataError('Registro não encontrado no servidor.')
  if (status === 403) {
    return new RemoteDataError('Seu perfil não tem permissão para esta operação no servidor.')
  }
  return new RemoteDataError(fallback)
}

export type PbRecord = Record<string, unknown> & { id: string }

/**
 * Coleção remota com cache local: hydrate() busca do PocketBase; peek/find/
 * filter leem o cache (offline incluso); create/update gravam no banco real.
 */
export class RemoteCollection<T> {
  private cache: T[] = []
  private hydratedOnce = false
  private inflight: Promise<void> | null = null
  private listeners = new Set<() => void>()

  constructor(
    private readonly collection: string,
    private readonly mapRecord: (record: PbRecord) => T,
    private readonly toRecord: (item: T) => Record<string, unknown>,
    private readonly storageKey: string,
  ) {
    this.restore()
  }

  private restore(): void {
    try {
      const raw = window.localStorage.getItem(this.storageKey)
      if (!raw) return
      const parsed: unknown = JSON.parse(raw)
      if (Array.isArray(parsed)) this.cache = parsed as T[]
    } catch {
      // Cache local inválido: ignora e recarrega do servidor.
    }
  }

  private persist(): void {
    try {
      window.localStorage.setItem(this.storageKey, JSON.stringify(this.cache))
    } catch {
      // Sem armazenamento local: o cache vive só nesta sessão.
    }
  }

  /** Verdadeiro depois da primeira leitura bem-sucedida do servidor. */
  get loaded(): boolean {
    return this.hydratedOnce
  }

  /** Busca a coleção no PocketBase e atualiza o cache (e o localStorage). */
  async hydrate(): Promise<void> {
    if (this.inflight) return this.inflight
    this.inflight = (async () => {
      let records: PbRecord[]
      try {
        records = (await pb.collection(this.collection).getFullList({
          sort: '-created',
          requestKey: null,
        })) as unknown as PbRecord[]
      } catch (error) {
        throw toRemoteError(error, 'Falha ao carregar os dados do servidor.')
      }
      this.cache = records.map((record) => this.mapRecord(record))
      this.hydratedOnce = true
      this.persist()
      this.listeners.forEach((listener) => listener())
    })().finally(() => {
      this.inflight = null
    })
    return this.inflight
  }

  /** Garante cache preenchido sem propagar erro (leitura offline usa o cache). */
  async ensureHydrated(): Promise<void> {
    if (this.hydratedOnce) return
    try {
      await this.hydrate()
    } catch {
      // Offline na primeira carga: segue com o que houver no localStorage.
    }
  }

  /** Lê tudo do cache (cópia profunda — telas não mutam o estado interno). */
  peek(): T[] {
    return cloneValue(this.cache)
  }

  find(predicate: (item: T) => boolean): T | undefined {
    const found = this.cache.find(predicate)
    return found ? cloneValue(found) : undefined
  }

  filter(predicate: (item: T) => boolean): T[] {
    return cloneValue(this.cache.filter(predicate))
  }

  /** Grava um novo registro no PocketBase e o acrescenta ao cache. */
  async create(item: T): Promise<T> {
    let record: PbRecord
    try {
      record = (await pb.collection(this.collection).create(this.toRecord(item), {
        requestKey: null,
      })) as unknown as PbRecord
    } catch (error) {
      throw toRemoteError(error, 'Falha ao salvar o registro no servidor.')
    }
    const mapped = this.mapRecord(record)
    this.cache.push(mapped)
    this.persist()
    this.listeners.forEach((listener) => listener())
    return cloneValue(mapped)
  }

  /** Atualiza o registro no PocketBase (gravação parcial) e reflete no cache. */
  async update(id: string, patch: Partial<T>): Promise<T> {
    const current = this.cache.find((item) => (item as { id: string }).id === id)
    if (!current) throw new RemoteDataError('Registro não encontrado no cache local.')
    const merged = { ...current, ...patch } as T
    let record: PbRecord
    try {
      record = (await pb.collection(this.collection).update(id, this.toRecord(merged), {
        requestKey: null,
      })) as unknown as PbRecord
    } catch (error) {
      throw toRemoteError(error, 'Falha ao atualizar o registro no servidor.')
    }
    const mapped = this.mapRecord(record)
    this.cache = this.cache.map((item) => ((item as { id: string }).id === id ? mapped : item))
    this.persist()
    this.listeners.forEach((listener) => listener())
    return cloneValue(mapped)
  }

  /** Exclui o registro no PocketBase e o retira do cache. */
  async remove(id: string): Promise<void> {
    try {
      await pb.collection(this.collection).delete(id, { requestKey: null })
    } catch (error) {
      throw toRemoteError(error, 'Falha ao excluir o registro no servidor.')
    }
    this.cache = this.cache.filter((item) => (item as { id: string }).id !== id)
    this.persist()
    this.listeners.forEach((listener) => listener())
  }

  /** Assina mudanças do cache (recarrega telas sem trocar de rota). */
  onChange(listener: () => void): () => void {
    this.listeners.add(listener)
    return () => {
      this.listeners.delete(listener)
    }
  }
}
