/**
 * Persistência da conferência (módulo 6 parte 2): grava os entregáveis em
 * ordem_entregaveis (uma linha por entregável da OS, chave = id do item),
 * os aceites do cliente em ordem_aceites (seed_ref = "ace:<id do registro>")
 * e o aval do Gestor em ordem_aceites (tipo "avali_gestor"; pedido e decisão).
 *
 * Toda falha de rede é silenciosa aqui: o estado local segue válido no
 * aparelho (e a fila offline cobre a retentativa dos fluxos do técnico).
 */
import { RemoteCollection } from './remoteStore'

/** Linha de entregável persistida em ordem_entregaveis. */
export interface EntregavelRow {
  id: string
  chave: string
  ordemId: string
  titulo?: string
  status?: string
  anexadoPor?: string
  anexadoAt?: string
  conferidoPor?: string
  conferidoAt?: string
  motivoDevolucao?: string
  devolvidoPor?: string
  devolvidoAt?: string
}

export interface EntregavelPersistInput {
  chave: string
  titulo?: string
  status?: string
  anexadoPor?: string
  anexadoAt?: string
  conferidoPor?: string
  conferidoAt?: string
  /** Passe '' explicitamente para limpar (ex.: devolução corrigida). */
  motivoDevolucao?: string
  devolvidoPor?: string
  devolvidoAt?: string
}

type EntregavelRecord = {
  id: string
  chave?: string
  ordem?: string
  titulo?: string
  status?: string
  anexado_por?: string
  anexado_em?: string
  conferido_por?: string
  conferido_em?: string
  motivo_devolucao?: string
  devolvido_por?: string
  devolvido_em?: string
}

function rowFromRecord(record: EntregavelRecord): EntregavelRow {
  return {
    id: record.id,
    chave: record.chave ?? '',
    ordemId: record.ordem ?? '',
    titulo: record.titulo || undefined,
    status: record.status || undefined,
    anexadoPor: record.anexado_por || undefined,
    anexadoAt: record.anexado_em || undefined,
    conferidoPor: record.conferido_por || undefined,
    conferidoAt: record.conferido_em || undefined,
    motivoDevolucao: record.motivo_devolucao || undefined,
    devolvidoPor: record.devolvido_por || undefined,
    devolvidoAt: record.devolvido_em || undefined,
  }
}

function rowToRecord(row: EntregavelRow): Record<string, unknown> {
  return {
    chave: row.chave,
    ordem: row.ordemId,
    titulo: row.titulo ?? '',
    status: row.status ?? '',
    anexado_por: row.anexadoPor ?? '',
    anexado_em: row.anexadoAt ?? '',
    conferido_por: row.conferidoPor ?? '',
    conferido_em: row.conferidoAt ?? '',
    motivo_devolucao: row.motivoDevolucao ?? '',
    devolvido_por: row.devolvidoPor ?? '',
    devolvido_em: row.devolvidoAt ?? '',
  }
}

const entregaveisRemote = new RemoteCollection<EntregavelRow>(
  'ordem_entregaveis',
  rowFromRecord,
  rowToRecord,
  'condutiva-remote-entregaveis',
)

/** Cache local (orderId → chave → linha) alimentado pela hidratação. */
const entregavelCache = new Map<string, Map<string, EntregavelRow>>()

/** Carrega as linhas de ordem_entregaveis para o cache local. */
export async function hydrateEntregaveis(orderId?: string): Promise<void> {
  try {
    await entregaveisRemote.ensureHydrated()
    if (!entregaveisRemote.loaded) return
    for (const row of entregaveisRemote.peek()) {
      if (!row.ordemId || !row.chave) continue
      if (orderId && row.ordemId !== orderId) continue
      let byItem = entregavelCache.get(row.ordemId)
      if (!byItem) {
        byItem = new Map()
        entregavelCache.set(row.ordemId, byItem)
      }
      byItem.set(row.chave, row)
    }
  } catch {
    // Offline/falha: segue com o que há no aparelho.
  }
}

/** Linhas já carregadas para a OS (somente leitura do cache). */
export function cachedEntregaveisFor(orderId: string): Map<string, EntregavelRow> {
  return entregavelCache.get(orderId) ?? new Map()
}

/** Cria (ou atualiza) a linha do entregável no banco, com cache otimista. */
export async function persistEntregavel(
  orderId: string,
  input: EntregavelPersistInput,
): Promise<void> {
  let byItem = entregavelCache.get(orderId)
  if (!byItem) {
    byItem = new Map()
    entregavelCache.set(orderId, byItem)
  }
  const existing = byItem.get(input.chave)
  const row: EntregavelRow = {
    id: existing?.id ?? '',
    chave: input.chave,
    ordemId: orderId,
    titulo: input.titulo ?? existing?.titulo,
    status: input.status ?? existing?.status,
    anexadoPor: input.anexadoPor ?? existing?.anexadoPor,
    anexadoAt: input.anexadoAt ?? existing?.anexadoAt,
    conferidoPor: input.conferidoPor ?? existing?.conferidoPor,
    conferidoAt: input.conferidoAt ?? existing?.conferidoAt,
    motivoDevolucao: input.motivoDevolucao ?? existing?.motivoDevolucao,
    devolvidoPor: input.devolvidoPor ?? existing?.devolvidoPor,
    devolvidoAt: input.devolvidoAt ?? existing?.devolvidoAt,
  }
  byItem.set(input.chave, row)
  try {
    if (existing?.id) {
      const { id: _ignored, ...rest } = row
      await entregaveisRemote.update(existing.id, rest as Partial<EntregavelRow>)
    } else {
      const created = await entregaveisRemote.create({ ...row, id: '' })
      byItem.set(input.chave, { ...row, id: created?.id ?? row.id })
    }
  } catch {
    // Offline/falha: mantém o estado otimista no cache.
  }
}

/** Linha de aceite/avaliação persistida em ordem_aceites. */
export interface AceiteRow {
  id: string
  seedRef: string
  ordemId: string
  tipo: string
  documento?: string
  assinatura?: string
  assinadoPor?: string
  cargoAssinante?: string
  emailDestinatario?: string
  status: string
  motivo?: string
  capturadoEm?: string
  latitude?: number
  longitude?: number
}

export interface AceitePersistInput {
  seedRef: string
  ordemId: string
  tipo: string
  documento?: string
  assinatura?: string
  assinadoPor?: string
  cargoAssinante?: string
  emailDestinatario?: string
  status: string
  motivo?: string
  capturadoEm?: string
  latitude?: number
  longitude?: number
}

type AceiteRecord = {
  id: string
  seed_ref?: string
  ordem?: string
  tipo?: string
  documento?: string
  assinatura?: string
  assinado_por?: string
  cargo_assinante?: string
  email_destinatario?: string
  status?: string
  motivo?: string
  capturado_em?: string
  latitude?: number
  longitude?: number
}

function aceiteFromRecord(record: AceiteRecord): AceiteRow {
  return {
    id: record.id,
    seedRef: record.seed_ref ?? '',
    ordemId: record.ordem ?? '',
    tipo: record.tipo ?? '',
    documento: record.documento || undefined,
    assinatura: record.assinatura || undefined,
    assinadoPor: record.assinado_por || undefined,
    cargoAssinante: record.cargo_assinante || undefined,
    emailDestinatario: record.email_destinatario || undefined,
    status: record.status ?? '',
    motivo: record.motivo || undefined,
    capturadoEm: record.capturado_em || undefined,
    latitude: typeof record.latitude === 'number' ? record.latitude : undefined,
    longitude: typeof record.longitude === 'number' ? record.longitude : undefined,
  }
}

function aceiteToRecord(row: AceiteRow): Record<string, unknown> {
  return {
    tipo: row.tipo,
    documento: row.documento ?? '',
    assinatura: row.assinatura ?? '',
    assinado_por: row.assinadoPor ?? '',
    cargo_assinante: row.cargoAssinante ?? '',
    email_destinatario: row.emailDestinatario ?? '',
    status: row.status,
    motivo: row.motivo ?? '',
    capturado_em: row.capturadoEm ?? '',
    latitude: row.latitude ?? '',
    longitude: row.longitude ?? '',
    ordem: row.ordemId,
    seed_ref: row.seedRef,
  }
}

const aceitesRemote = new RemoteCollection<AceiteRow>(
  'ordem_aceites',
  aceiteFromRecord,
  aceiteToRecord,
  'condutiva-remote-aceites',
)

const aceiteCache = new Map<string, AceiteRow>()

/** Carrega as linhas de ordem_aceites para o cache local. */
export async function hydrateAceites(): Promise<void> {
  try {
    await aceitesRemote.ensureHydrated()
    if (!aceitesRemote.loaded) return
    for (const row of aceitesRemote.peek()) {
      if (row.seedRef) aceiteCache.set(row.seedRef, row)
    }
  } catch {
    // Offline/falha: segue com o que há no aparelho.
  }
}

/** Todas as linhas de aceite carregadas (para hidratar as OS). */
export function listAceites(): AceiteRow[] {
  return [...aceiteCache.values()]
}

/** Linhas de aval do Gestor (ordem_aceites, tipo "avali_gestor"). */
export function listAvaliacoes(): AceiteRow[] {
  return listAceites().filter((row) => row.tipo === 'avali_gestor')
}

/** Cria (ou atualiza, por seed_ref) a linha de aceite no banco. */
export async function persistAceite(input: AceitePersistInput): Promise<void> {
  const existing = aceiteCache.get(input.seedRef)
  const row: AceiteRow = {
    id: existing?.id ?? '',
    seedRef: input.seedRef,
    ordemId: input.ordemId,
    tipo: input.tipo,
    documento: input.documento || existing?.documento,
    assinatura: input.assinatura || existing?.assinatura,
    assinadoPor: input.assinadoPor || existing?.assinadoPor,
    cargoAssinante: input.cargoAssinante || existing?.cargoAssinante,
    emailDestinatario: input.emailDestinatario || existing?.emailDestinatario,
    status: input.status,
    motivo: input.motivo || existing?.motivo,
    capturadoEm: input.capturadoEm || existing?.capturadoEm,
    latitude: input.latitude ?? existing?.latitude,
    longitude: input.longitude ?? existing?.longitude,
  }
  aceiteCache.set(input.seedRef, row)
  try {
    if (existing?.id) {
      const { id: _ignored, ...rest } = row
      await aceitesRemote.update(existing.id, rest as Partial<AceiteRow>)
    } else {
      const created = await aceitesRemote.create({ ...row, id: '' })
      aceiteCache.set(input.seedRef, { ...row, id: created?.id ?? row.id })
    }
  } catch {
    // Offline/falha: mantém o estado otimista no cache.
  }
}

/** Atualiza o status do aceite por e-mail (aprovação do Líder Técnico). */
export async function updateAceiteStatus(
  orderId: string,
  recordId: string,
  status: string,
): Promise<void> {
  const seedRef = `ace:${recordId}`
  const row = aceiteCache.get(seedRef)
  if (!row || row.ordemId !== orderId) return
  row.status = status
  aceiteCache.set(seedRef, row)
  try {
    if (row.id) {
      const { id: _ignored, ...rest } = row
      await aceitesRemote.update(row.id, rest as Partial<AceiteRow>)
    }
  } catch {
    // Offline/falha: mantém o estado otimista no cache.
  }
}

/** Registra o pedido de aval do Gestor (idempotente por OS). */
export async function persistAvaliacaoPedido(
  orderId: string,
  requestedBy: string,
  at: string,
): Promise<void> {
  await persistAceite({
    seedRef: `aval:pedido:${orderId}`,
    ordemId: orderId,
    tipo: 'avali_gestor',
    status: 'pedido',
    assinadoPor: requestedBy,
    capturadoEm: at,
  })
}

/** Registra a decisão do Gestor (aval ou ressalva, com comentário). */
export async function persistAvaliacaoDecisao(
  orderId: string,
  decision: 'aval' | 'ressalva',
  comment: string,
  givenBy: string,
  at: string,
): Promise<void> {
  await persistAceite({
    seedRef: `aval:decisao:${orderId}:${at}`,
    ordemId: orderId,
    tipo: 'avali_gestor',
    status: decision,
    motivo: comment,
    assinadoPor: givenBy,
    capturadoEm: at,
  })
}
