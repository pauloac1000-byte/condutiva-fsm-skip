import type { ServiceOrder } from '@/services/domainTypes'
import { exampleData } from '@/data/demoData'
import { canViewOrder, currentAccessContext, PermissionDeniedError } from '@/services/accessControl'
import { ValidationError } from '@/services/clientService'
import { deliverablesComplete, findStoredOrder } from '@/services/orderService'
import { ordersRemote, type StoredOrder } from '@/services/orderRemote'
import { hydrateOrderClientData } from '@/services/orderClientHydrator'
import { partnerNetworkService } from '@/services/partnerNetworkService'
import pb from '@/lib/pocketbase/client'
import { RemoteCollection } from '@/services/remoteStore'
import { cloneValue } from '@/services/serviceUtils'
import { registerDerivedAlert, removeDerivedAlert } from '@/services/alertsStore'

/**
 * Oferta de OS a parceiro externo — coleção real `ofertas_parceiro`
 * (PocketBase) com cache offline no aparelho (mesmo padrão dos demais módulos
 * convertidos). O Líder Técnico (ou o Gestor) oferece uma OS a um parceiro da
 * Equipe; o parceiro tem até 2 horas para aceitar ou recusar. Recusa OU
 * expiração do prazo devolvem a OS ao Líder Técnico (disponível para
 * designação interna) e disparam alerta no sino com id estável
 * `alerta-oferta-<orderId>` — nunca duplicado. Nenhum status novo: o ciclo de
 * vida de 12 status permanece igual; a oferta é um "crachá" ao lado da OS.
 *
 * Ids: a coleção referencia a OS pela relation `ordem` (pbId do registro) e o
 * parceiro pela relation `parceiro` (pbId do cadastro de pessoas). As sessões
 * e as telas, porém, falam o id local da pessoa (`tec-06`, seed_ref da
 * collection `pessoas`) e o número público da OS (OS-AAAA-0000) — a tradução
 * nos dois sentidos fica AQUI, escondida das telas.
 */

/** Prazo de resposta do parceiro: 2 horas. */
export const OFFER_WINDOW_MS = 2 * 60 * 60 * 1000

export type PartnerOfferStatus = 'Pendente' | 'Aceita' | 'Recusada' | 'Expirada'

export interface PartnerOffer {
  id: string
  orderId: string
  /** Id da pessoa da Equipe (type "Parceiro") que recebeu a oferta. */
  partnerId: string
  partnerName: string
  /** Valor acordado por OS, informado pelo Líder/Gestor (obrigatório). */
  value: number
  offeredBy: string
  offeredAt: string
  /** ISO — offeredAt + 2h. */
  expiresAt: string
  status: PartnerOfferStatus
  rejectionReason?: string
  decidedAt?: string
}

/** Linha interna: ids como estão no banco (relations em pbId). */
interface OfferRow {
  id: string
  /** Id do registro PocketBase da OS (relation `ordem`). */
  ordemId: string
  /** Valor cru da relation `parceiro` (pbId do cadastro de pessoas). */
  parceiroRaw: string
  /** Número público da OS gravado no seed_ref (fallback offline). */
  seedOrderId: string
  /** Id local da pessoa no seed_ref (fallback quando o cache não tem a OS). */
  seedPartnerId: string
  partnerName: string
  value: number
  offeredBy: string
  offeredAt: string
  expiresAt: string
  status: PartnerOfferStatus
  rejectionReason?: string
  decidedAt?: string
}

/** Linha da visão "Meus pagamentos" do parceiro. */
export interface PartnerPaymentRow {
  orderId: string
  clientName?: string
  location: string
  status: ServiceOrder['status']
  /** Valor acordado — só existe quando o parceiro aceitou a oferta. */
  value?: number
  /** Verdadeiro quando TODOS os entregáveis obrigatórios foram validados. */
  validated: boolean
  concludedAt?: string
}

/* ------------------------------------------------------------------ */
/* Coleção remota (PocketBase) com cache local                         */
/* ------------------------------------------------------------------ */

type OfertaRecord = {
  id: string
  ordem?: string
  parceiro?: string
  parceiro_nome?: string
  valor?: number
  oferecida_por?: string
  oferecida_em?: string
  expira_em?: string
  status?: string
  motivo_recusa?: string
  decidida_em?: string
  seed_ref?: string
}

function str(value: unknown): string | undefined {
  const text = typeof value === 'string' ? value.trim() : ''
  return text ? text : undefined
}

function num(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

/**
 * seed_ref das ofertas: "oferta-<número público da OS>-<id da pessoa>".
 * O número pode conter hífen (OS-2024-050), então o corte é feito pelo
 * prefixo conhecido e o restante fica como veio (o casamento exato com a
 * pessoa/OS é feito pelas relations e pelos caches).
 */
function parseSeedRef(seedRef: string): { orderId: string; partnerId: string } {
  if (!seedRef.startsWith('oferta-')) return { orderId: seedRef, partnerId: '' }
  const rest = seedRef.slice('oferta-'.length)
  // O número da OS contém hífens (OS-2024-050): casa pelo prefixo mais longo
  // conhecido, e o que sobra é o id local da pessoa.
  const byOrder = ordersRemote
    .peek()
    .map((item) => item.id)
    .sort((a, b) => b.length - a.length)
    .find((id) => rest.startsWith(`${id}-`))
  if (byOrder) return { orderId: byOrder, partnerId: rest.slice(byOrder.length + 1) }
  return { orderId: rest, partnerId: '' }
}

function ofertaFromRecord(record: OfertaRecord): OfferRow {
  const seed = parseSeedRef(str(record.seed_ref) ?? '')
  return {
    id: record.id,
    ordemId: str(record.ordem) ?? '',
    parceiroRaw: str(record.parceiro) ?? '',
    seedOrderId: seed.orderId,
    seedPartnerId: seed.partnerId,
    partnerName: str(record.parceiro_nome) ?? '',
    value: num(record.valor) ?? 0,
    offeredBy: str(record.oferecida_por) ?? '',
    offeredAt: str(record.oferecida_em) ?? '',
    expiresAt: str(record.expira_em) ?? '',
    status: (record.status as PartnerOfferStatus) ?? 'Pendente',
    rejectionReason: str(record.motivo_recusa),
    decidedAt: str(record.decidida_em),
  }
}

function ofertaToRecord(row: OfferRow): Record<string, unknown> {
  return {
    ordem: row.ordemId,
    parceiro: row.parceiroRaw,
    parceiro_nome: row.partnerName,
    valor: row.value,
    oferecida_por: row.offeredBy,
    oferecida_em: row.offeredAt,
    expira_em: row.expiresAt,
    status: row.status,
    motivo_recusa: row.rejectionReason ?? '',
    decidida_em: row.decidedAt ?? null,
    seed_ref: `oferta-${row.seedOrderId}-${row.seedPartnerId}`,
  }
}

const ofertasRemote = new RemoteCollection<OfferRow>(
  'ofertas_parceiro',
  ofertaFromRecord,
  ofertaToRecord,
  'condutiva.remote.ofertas_parceiro',
)

/* ------------------------------------------------------------------ */
/* Tradução de ids: pessoa local (tec-06) <-> pbId da relation         */
/* ------------------------------------------------------------------ */

interface PessoaRef {
  id: string
  seedRef: string
  nome: string
}

let pessoasPromise: Promise<PessoaRef[]> | null = null

/** Cadastro de pessoas em formato cru (id + seed_ref + nome), 1 leitura/sessão. */
function pessoasRefs(): Promise<PessoaRef[]> {
  if (!pessoasPromise) {
    pessoasPromise = pb
      .collection('pessoas')
      .getFullList({ sort: '-created', requestKey: null })
      .then((records) =>
        (records as unknown as Array<Record<string, unknown>>).map((record) => ({
          id: String(record.id ?? ''),
          seedRef: typeof record.seed_ref === 'string' ? record.seed_ref : '',
          nome: typeof record.nome === 'string' ? record.nome : '',
        })),
      )
      .catch(() => [] as PessoaRef[])
  }
  return pessoasPromise
}

function normalizeKey(value: string): string {
  return value
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
}

/** Id local da pessoa (o que a sessão/telas usam) a partir do pbId da relation. */
async function parceiroLocalId(parceiroRaw: string, partnerName: string): Promise<string> {
  if (!parceiroRaw) return ''
  const refs = await pessoasRefs()
  const ref = refs.find((item) => item.id === parceiroRaw)
  if (ref?.seedRef) return ref.seedRef
  const member = exampleData.team.find(
    (item) => normalizeKey(item.name) === normalizeKey(partnerName),
  )
  return member?.id ?? parceiroRaw
}

/** pbId da pessoa (relation `parceiro`) a partir do id local informado pela tela. */
async function parceiroPbId(localId: string, partnerName: string): Promise<string> {
  if (!localId) return ''
  const refs = await pessoasRefs()
  const ref =
    refs.find((item) => item.seedRef === localId) ??
    refs.find((item) => item.id === localId) ??
    refs.find(
      (item) =>
        (item.nome && normalizeKey(item.nome) === normalizeKey(partnerName)) || item.id === localId,
    )
  return ref?.id ?? localId
}

/* ------------------------------------------------------------------ */
/* Hidratação e leitura                                                */
/* ------------------------------------------------------------------ */

let hydrateStarted = false

/** Hidrata ofertas + ordens (uma vez por sessão; offline segue com o cache). */
async function hydrateAll(): Promise<void> {
  hydrateStarted = true
  await Promise.all([ofertasRemote.ensureHydrated(), ordersRemote.ensureHydrated()])
  // Nomes de cliente/planta das OS também vêm dos vínculos reais do banco
  // (telas do parceiro mostram o cliente certo quando o vínculo existe).
  await hydrateOrderClientData()
}

/** Dispara a hidratação sem esperar (uso nas leituras síncronas). */
function kickHydration(): void {
  if (hydrateStarted) return
  void hydrateAll().catch(() => {
    hydrateStarted = false
  })
}

/** Número público da OS da oferta (relation `ordem` → cache das ordens). */
function publicOrderId(row: OfferRow): string {
  if (row.ordemId) {
    const stored = ordersRemote.find((order) => order.pbId === row.ordemId)
    if (stored) return stored.id
  }
  return row.seedOrderId || row.ordemId
}

/** Oferta no formato das telas (ids locais já traduzidos). */
async function toView(row: OfferRow): Promise<PartnerOffer> {
  return {
    id: row.id,
    orderId: publicOrderId(row),
    partnerId: await parceiroLocalId(row.parceiroRaw, row.partnerName),
    partnerName: row.partnerName,
    value: row.value,
    offeredBy: row.offeredBy,
    offeredAt: row.offeredAt,
    expiresAt: row.expiresAt,
    status: row.status,
    rejectionReason: row.rejectionReason,
    decidedAt: row.decidedAt,
  }
}

async function sortedViews(rows: OfferRow[]): Promise<PartnerOffer[]> {
  const views = await Promise.all(rows.map(toView))
  return views.sort((a, b) => b.offeredAt.localeCompare(a.offeredAt))
}

/** A oferta é desta pessoa? (aceita id local, pbId ou nome — sessões variam). */
async function offerIsForPartner(row: OfferRow, technicianId?: string): Promise<boolean> {
  if (!technicianId) return false
  if (row.parceiroRaw === technicianId) return true
  const localId = await parceiroLocalId(row.parceiroRaw, row.partnerName)
  if (localId === technicianId) return true
  const member = exampleData.team.find((item) => item.id === technicianId)
  return Boolean(member && normalizeKey(member.name) === normalizeKey(row.partnerName))
}

/* ------------------------------------------------------------------ */
/* Alertas do sino (memória, id estável por OS)                        */
/* ------------------------------------------------------------------ */

function upsertAlert(input: {
  id: string
  teamProfile?: 'parceiro'
  severity: 'info' | 'warning'
  title: string
  description: string
}): void {
  removeDerivedAlert(input.id)
  registerDerivedAlert({
    id: input.id,
    type: 'Equipe',
    severity: input.severity,
    title: input.title,
    description: input.description,
    date: new Date().toISOString(),
    read: false,
    teamProfile: input.teamProfile,
  })
}

/** Histórico da OS no formato do app. */
function historyEntry(orderId: string, event: string, author: string) {
  return { id: `${orderId}-H${Date.now()}`, date: new Date().toISOString(), event, author }
}

/** Grava a OS direto no banco (sem passar pelo filtro de visibilidade — a
 *  própria oferta comprova o vínculo do parceiro com a OS). */
async function saveOrder(
  stored: StoredOrder,
  mutate: (draft: StoredOrder) => void,
): Promise<StoredOrder> {
  const draft = cloneValue(stored)
  mutate(draft)
  return ordersRemote.update(stored.pbId, draft)
}

/** Devolução ao Líder: limpa designação do parceiro e toca o sino dele. */
async function returnToLeader(
  row: OfferRow,
  why: 'Recusada' | 'Expirada',
  motivo: string,
): Promise<void> {
  const orderId = publicOrderId(row)
  const stored = await findStoredOrder(orderId).catch(() => undefined)
  const parceiroLocal = await parceiroLocalId(row.parceiroRaw, row.partnerName)
  if (stored) {
    try {
      await saveOrder(stored, (draft) => {
        if (
          !draft.technicianId ||
          draft.technicianId === row.parceiroRaw ||
          draft.technicianId === parceiroLocal
        ) {
          draft.technicianId = undefined
        }
        draft.history.push(
          historyEntry(
            draft.id,
            `oferta ao parceiro externo ${row.partnerName} foi ${why.toLowerCase()}; OS devolvida ao Líder Técnico`,
            'Sistema',
          ),
        )
      })
    } catch {
      // Sem conexão: o alerta ainda assim é registrado para o Líder.
    }
  }
  upsertAlert({
    id: `alerta-oferta-${orderId}`,
    severity: 'warning',
    title: `Oferta devolvida — ${orderId}`,
    description:
      `${row.partnerName} ${why === 'Recusada' ? 'recusou' : 'não respondeu'} a oferta de ${orderId}. ` +
      `${motivo} A OS voltou para a sua fila, disponível para designação interna.`,
  })
}

/** Expira as ofertas vencidas (lazy, executado a cada leitura assíncrona). */
async function expireDueOffers(): Promise<void> {
  await hydrateAll()
  if (!ofertasRemote.loaded) return
  const now = Date.now()
  for (const row of ofertasRemote.peek()) {
    if (row.status !== 'Pendente') continue
    if (new Date(row.expiresAt).getTime() > now) continue
    const decidedAt = new Date().toISOString()
    try {
      await ofertasRemote.update(row.id, { status: 'Expirada', decidedAt })
    } catch {
      // Offline: tenta de novo na próxima leitura.
      continue
    }
    await returnToLeader(row, 'Expirada', 'Prazo de 2 horas expirou sem resposta.')
  }
}

export const partnerOfferService = {
  /** Todas as ofertas visíveis para o perfil atual (expiração lazy aplicada). */
  async list(): Promise<PartnerOffer[]> {
    await expireDueOffers()
    const context = currentAccessContext()
    const rows = ofertasRemote.peek()
    if (context.profile === 'lider' || context.profile === 'gestor')
      return cloneValue(await sortedViews(rows))
    if (context.profile === 'parceiro') {
      const mine: OfferRow[] = []
      for (const row of rows) {
        if (row.status === 'Pendente' || (await offerIsForPartner(row, context.technicianId))) {
          mine.push(row)
        }
      }
      return cloneValue(await sortedViews(mine))
    }
    return []
  },

  /** Ofertas pendentes do parceiro logado (para "Ofertas recebidas"). */
  async listForPartner(): Promise<PartnerOffer[]> {
    await expireDueOffers()
    const context = currentAccessContext()
    if (context.profile !== 'parceiro') return []
    const mine: OfferRow[] = []
    for (const row of ofertasRemote.peek()) {
      if (row.status !== 'Pendente') continue
      if (await offerIsForPartner(row, context.technicianId)) mine.push(row)
    }
    return cloneValue(await sortedViews(mine))
  },

  /** Oferta mais recente de uma OS (ou null). Leitura síncrona p/ seções. */
  offerForOrder(orderId: string): PartnerOffer | null {
    kickHydration()
    const now = Date.now()
    const views = ofertasRemote
      .peek()
      .map((row) => ({
        row,
        orderId: publicOrderId(row),
      }))
      .filter((entry) => entry.orderId === orderId)
      .map((entry) => ({
        id: entry.row.id,
        orderId: entry.orderId,
        // Id local síncrono: seed_ref quando possível; refino async nas telas.
        partnerId: entry.row.seedPartnerId || entry.row.parceiroRaw,
        partnerName: entry.row.partnerName,
        value: entry.row.value,
        offeredBy: entry.row.offeredBy,
        offeredAt: entry.row.offeredAt,
        expiresAt: entry.row.expiresAt,
        status: entry.row.status,
        rejectionReason: entry.row.rejectionReason,
        decidedAt: entry.row.decidedAt,
      }))
      .sort((a, b) => b.offeredAt.localeCompare(a.offeredAt))
    const found = views[0]
    if (!found) return null
    if (found.status === 'Pendente' && new Date(found.expiresAt).getTime() <= now) {
      // Expiração vira persistida na próxima leitura assíncrona.
      return { ...found, status: 'Expirada' }
    }
    return found
  },

  /** Parceiro aceita a oferta: a OS fica designada a ele (mesmo app de campo). */
  async accept(offerId: string): Promise<ServiceOrder> {
    await expireDueOffers()
    const context = currentAccessContext()
    if (context.profile !== 'parceiro') {
      throw new PermissionDeniedError('Apenas o Parceiro Externo responde às ofertas recebidas.')
    }
    const row = ofertasRemote.find((item) => item.id === offerId)
    if (!row || !(await offerIsForPartner(row, context.technicianId))) {
      throw new PermissionDeniedError('Esta oferta não foi endereçada a você.')
    }
    if (row.status !== 'Pendente') throw new ValidationError('Esta oferta já foi respondida.')
    const orderId = publicOrderId(row)
    const stored = await findStoredOrder(orderId)
    if (!stored) throw new Error('Ordem de serviço não encontrada.')
    await ofertasRemote.update(offerId, {
      status: 'Aceita',
      decidedAt: new Date().toISOString(),
    })
    const updated = await saveOrder(stored, (draft) => {
      draft.technicianId = context.technicianId
      draft.history.push(
        historyEntry(
          draft.id,
          `aceitou a oferta e ficou designado à OS (execução pelo parceiro ${row.partnerName})`,
          context.userName,
        ),
      )
    })
    // Limpa o alerta de devolução anterior desta OS, se existir.
    removeDerivedAlert(`alerta-oferta-${orderId}`)
    return cloneValue(updated)
  },

  /** Parceiro recusa a oferta (motivo opcional): OS volta ao Líder + alerta. */
  async reject(offerId: string, reason?: string): Promise<ServiceOrder> {
    await expireDueOffers()
    const context = currentAccessContext()
    if (context.profile !== 'parceiro') {
      throw new PermissionDeniedError('Apenas o Parceiro Externo responde às ofertas recebidas.')
    }
    const row = ofertasRemote.find((item) => item.id === offerId)
    if (!row || !(await offerIsForPartner(row, context.technicianId))) {
      throw new PermissionDeniedError('Esta oferta não foi endereçada a você.')
    }
    if (row.status !== 'Pendente') throw new ValidationError('Esta oferta já foi respondida.')
    const rejectionReason = reason?.trim() || undefined
    await ofertasRemote.update(offerId, {
      status: 'Recusada',
      rejectionReason,
      decidedAt: new Date().toISOString(),
    })
    await returnToLeader(
      row,
      'Recusada',
      rejectionReason ? `Motivo: ${rejectionReason}.` : 'Sem motivo informado.',
    )
    const orderId = publicOrderId(row)
    const stored = await findStoredOrder(orderId).catch(() => undefined)
    return stored ? cloneValue(stored) : ({} as ServiceOrder)
  },

  /**
   * Líder Técnico/Gestor oferece a OS a um parceiro, com o VALOR ACORDADO
   * (obrigatório). Não cria status novo e não tira a OS de quem já a tem —
   * a designação só acontece quando o parceiro aceita.
   */
  async createOffer(input: {
    orderId: string
    partnerId: string
    value: number
  }): Promise<PartnerOffer> {
    const context = currentAccessContext()
    if (context.profile !== 'lider' && context.profile !== 'gestor') {
      throw new PermissionDeniedError(
        'Apenas o Líder Técnico ou o Gestor pode oferecer uma OS a um parceiro.',
      )
    }
    const stored = await findStoredOrder(input.orderId)
    if (!stored || !canViewOrder(context, stored)) {
      throw new Error('Ordem de serviço não encontrada.')
    }
    if (['Concluída', 'Faturada', 'Cancelada'].includes(stored.status)) {
      throw new ValidationError('Esta OS já está encerrada — não pode ser oferecida a um parceiro.')
    }
    // Nome do parceiro: primeiro no cadastro remoto, depois na equipe de demo.
    const member = exampleData.team.find((item) => item.id === input.partnerId) ??
      exampleData.team.find((item) => item.name === input.partnerId) ?? {
        id: input.partnerId,
        name: input.partnerId,
      }
    // Trava da rede: só parceiro APROVADO no funil da Rede de Parceiros recebe
    // oferta de OS (casamento Equipe ↔ rede por nome ou e-mail).
    if (!partnerNetworkService.isTeamMemberApproved(member)) {
      throw new PermissionDeniedError(
        `Parceiro ainda não aprovado na rede — conclua o funil antes de oferecer OS (${member.name} está fora da etapa "Aprovado").`,
      )
    }
    const value = Number(input.value)
    if (!Number.isFinite(value) || value <= 0) {
      throw new ValidationError('Informe o valor acordado por OS (obrigatório).')
    }
    await hydrateAll()
    const parceiroRaw = await parceiroPbId(input.partnerId, member.name)
    await expireDueOffers()
    if (
      ofertasRemote
        .peek()
        .some(
          (row) =>
            (publicOrderId(row) === stored.id || row.seedOrderId === stored.id) &&
            row.status === 'Pendente',
        )
    ) {
      throw new ValidationError('Já existe uma oferta pendente para esta OS.')
    }
    const now = Date.now()
    const offeredAt = new Date(now).toISOString()
    const created = await ofertasRemote.create({
      id: '',
      ordemId: stored.pbId,
      seedOrderId: stored.id,
      parceiroRaw,
      seedPartnerId: input.partnerId,
      partnerName: member.name,
      value,
      offeredBy: context.userName,
      offeredAt,
      expiresAt: new Date(now + OFFER_WINDOW_MS).toISOString(),
      status: 'Pendente',
    })
    await saveOrder(stored, (draft) => {
      draft.history.push(
        historyEntry(
          draft.id,
          `ofereceu a OS ao parceiro externo ${member.name} (resposta em até 2 horas)`,
          context.userName,
        ),
      )
    }).catch(() => {
      // Oferta gravada; histórico da OS segue na próxima tentativa.
    })
    // Sino do parceiro: nova oferta recebida (visível só para ele).
    upsertAlert({
      id: `alerta-oferta-recebida-${created.id}`,
      teamProfile: 'parceiro',
      severity: 'info',
      title: `Nova oferta — ${stored.id}`,
      description:
        `${context.userName} ofereceu ${stored.id} a você. ` +
        `Valor acordado: R$ ${value.toFixed(2).replace('.', ',')}. Responda em até 2 horas.`,
    })
    return {
      id: created.id,
      orderId: stored.id,
      partnerId: input.partnerId,
      partnerName: member.name,
      value,
      offeredBy: context.userName,
      offeredAt,
      expiresAt: created.expiresAt,
      status: created.status,
    }
  },

  /**
   * Visão "Meus pagamentos" do parceiro: só entram no valor a receber as OS
   * dele com TODOS os entregáveis obrigatórios validados (relatório, laudos
   * quando aplicável e aceite) e sem validação pendente. As demais aparecem
   * como "em execução / aguardando validação" e não somam.
   */
  async paymentsForPartner(): Promise<PartnerPaymentRow[]> {
    await expireDueOffers()
    const context = currentAccessContext()
    if (context.profile !== 'parceiro') return []
    await ordersRemote.ensureHydrated()
    const accepted = new Map<string, number>()
    for (const row of ofertasRemote.peek()) {
      if (row.status !== 'Aceita') continue
      if (!(await offerIsForPartner(row, context.technicianId))) continue
      accepted.set(publicOrderId(row), row.value)
    }
    return cloneValue(
      ordersRemote
        .peek()
        .filter((order) => order.technicianId === context.technicianId)
        .map((order) => ({
          orderId: order.id,
          clientName: order.clientName,
          location: order.location,
          status: order.status,
          value: accepted.get(order.id),
          validated: deliverablesComplete(order) && !order.validationPending,
          concludedAt: order.concludedAt,
        }))
        .sort((a, b) => a.orderId.localeCompare(b.orderId)),
    )
  },
}
