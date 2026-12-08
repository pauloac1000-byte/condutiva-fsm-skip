import { exampleData, type ServiceOrder } from '@/data/exampleData'
import { canViewOrder, currentAccessContext, PermissionDeniedError } from '@/services/accessControl'
import { ValidationError } from '@/services/clientService'
import { deliverablesComplete } from '@/services/orderService'
import { partnerNetworkService } from '@/services/partnerNetworkService'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'

/**
 * Oferta de OS a parceiro externo (padrão offline/localStorage do projeto).
 * O Líder Técnico (ou o Gestor) oferece uma OS a um parceiro da Equipe; o
 * parceiro tem até 2 horas para aceitar ou recusar. Recusa OU expiração do
 * prazo devolvem a OS ao Líder Técnico (disponível para designação interna) e
 * disparam alerta no sino com id estável `alerta-oferta-<orderId>` — nunca
 * duplicado. Nenhum status novo: o ciclo de vida de 12 status permanece igual;
 * a oferta é um "crachá" ao lado da OS, não um status.
 */

const STORAGE_KEY = 'condutiva-fsm-partner-offers'

/** Prazo de resposta do parceiro: 2 horas. */
export const OFFER_WINDOW_MS = 2 * 60 * 60 * 1000

export type PartnerOfferStatus = 'Pendente' | 'Aceita' | 'Recusada' | 'Expirada'

export interface PartnerOffer {
  id: string
  orderId: string
  /** id da pessoa da Equipe (type "Parceiro") que recebeu a oferta. */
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

function loadOffers(): PartnerOffer[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as PartnerOffer[]) : []
  } catch {
    return []
  }
}

function saveOffers(offers: PartnerOffer[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(offers))
  } catch {
    // Sem armazenamento local a oferta vive só nesta sessão.
  }
}

/** Alerta id estável por OS: remove o anterior antes de inserir (nunca duplica). */
function upsertAlert(input: {
  id: string
  type: 'Equipe'
  teamProfile?: 'parceiro'
  severity: 'info' | 'warning'
  title: string
  description: string
}): void {
  exampleData.alerts = exampleData.alerts.filter((alert) => alert.id !== input.id)
  exampleData.alerts.unshift({
    id: input.id,
    type: input.type,
    severity: input.severity,
    title: input.title,
    description: input.description,
    date: new Date().toISOString(),
    read: false,
    teamProfile: input.teamProfile,
  })
}

/** Devolução ao Líder: limpa designação do parceiro e toca o sino dele. */
function returnToLeader(
  order: ServiceOrder,
  offer: PartnerOffer,
  why: 'Recusada' | 'Expirada',
): void {
  if (order.technicianId === offer.partnerId) order.technicianId = undefined
  const motivo =
    why === 'Recusada'
      ? offer.rejectionReason
        ? `Motivo: ${offer.rejectionReason}.`
        : 'Sem motivo informado.'
      : 'Prazo de 2 horas expirou sem resposta.'
  upsertAlert({
    id: `alerta-oferta-${order.id}`,
    type: 'Equipe',
    severity: 'warning',
    title: `Oferta devolvida — ${order.id}`,
    description:
      `${offer.partnerName} ${why === 'Recusada' ? 'recusou' : 'não respondeu'} a oferta de ${order.id}. ` +
      `${motivo} A OS voltou para a sua fila, disponível para designação interna.`,
  })
  order.history.push({
    id: `${order.id}-H${Date.now()}`,
    date: new Date().toISOString(),
    event: `oferta ao parceiro externo ${offer.partnerName} foi ${why.toLowerCase()}; OS devolvida ao Líder Técnico`,
    author: 'Sistema',
  })
}

/** Expira as ofertas vencidas (lazy, executado a cada leitura). */
function expireDueOffers(): void {
  const offers = loadOffers()
  const now = Date.now()
  let changed = false
  for (const offer of offers) {
    if (offer.status !== 'Pendente') continue
    if (new Date(offer.expiresAt).getTime() > now) continue
    const order = exampleData.orders.find((item) => item.id === offer.orderId)
    offer.status = 'Expirada'
    offer.decidedAt = new Date().toISOString()
    if (order) returnToLeader(order, offer, 'Expirada')
    changed = true
  }
  if (changed) saveOffers(offers)
}

function sortedOffers(): PartnerOffer[] {
  return loadOffers().sort((a, b) => b.offeredAt.localeCompare(a.offeredAt))
}

export const partnerOfferService = {
  /** Todas as ofertas visíveis para o perfil atual (expiração lazy aplicada). */
  async list(): Promise<PartnerOffer[]> {
    await simulateLatency()
    expireDueOffers()
    const context = currentAccessContext()
    if (context.profile === 'lider' || context.profile === 'gestor')
      return cloneValue(sortedOffers())
    if (context.profile === 'parceiro') {
      return cloneValue(sortedOffers().filter((offer) => offer.partnerId === context.technicianId))
    }
    return []
  },

  /** Ofertas pendentes do parceiro logado (para "Ofertas recebidas"). */
  async listForPartner(): Promise<PartnerOffer[]> {
    await simulateLatency()
    expireDueOffers()
    const context = currentAccessContext()
    if (context.profile !== 'parceiro') return []
    return cloneValue(
      sortedOffers().filter(
        (offer) => offer.status === 'Pendente' && offer.partnerId === context.technicianId,
      ),
    )
  },

  /** Oferta mais recente de uma OS (ou null). Leitura síncrona p/ seções. */
  offerForOrder(orderId: string): PartnerOffer | null {
    expireDueOffers()
    return sortedOffers().find((offer) => offer.orderId === orderId) ?? null
  },

  /** Parceiro aceita a oferta: a OS fica designada a ele (mesmo app de campo). */
  async accept(offerId: string): Promise<ServiceOrder> {
    await simulateLatency()
    expireDueOffers()
    const context = currentAccessContext()
    if (context.profile !== 'parceiro') {
      throw new PermissionDeniedError('Apenas o Parceiro Externo responde às ofertas recebidas.')
    }
    const offers = loadOffers()
    const offer = offers.find((item) => item.id === offerId)
    if (!offer || offer.partnerId !== context.technicianId) {
      throw new PermissionDeniedError('Esta oferta não foi endereçada a você.')
    }
    if (offer.status !== 'Pendente') throw new ValidationError('Esta oferta já foi respondida.')
    const order = exampleData.orders.find((item) => item.id === offer.orderId)
    if (!order) throw new Error('Ordem de serviço não encontrada.')
    offer.status = 'Aceita'
    offer.decidedAt = new Date().toISOString()
    order.technicianId = context.technicianId
    order.history.push({
      id: `${order.id}-H${Date.now()}`,
      date: new Date().toISOString(),
      event: `aceitou a oferta e ficou designado à OS (execução pelo parceiro ${offer.partnerName})`,
      author: context.userName,
    })
    saveOffers(offers)
    // Limpa o alerta de devolução anterior desta OS, se existir.
    exampleData.alerts = exampleData.alerts.filter(
      (alert) => alert.id !== `alerta-oferta-${order.id}`,
    )
    return cloneValue(order)
  },

  /** Parceiro recusa a oferta (motivo opcional): OS volta ao Líder + alerta. */
  async reject(offerId: string, reason?: string): Promise<ServiceOrder> {
    await simulateLatency()
    expireDueOffers()
    const context = currentAccessContext()
    if (context.profile !== 'parceiro') {
      throw new PermissionDeniedError('Apenas o Parceiro Externo responde às ofertas recebidas.')
    }
    const offers = loadOffers()
    const offer = offers.find((item) => item.id === offerId)
    if (!offer || offer.partnerId !== context.technicianId) {
      throw new PermissionDeniedError('Esta oferta não foi endereçada a você.')
    }
    if (offer.status !== 'Pendente') throw new ValidationError('Esta oferta já foi respondida.')
    offer.status = 'Recusada'
    offer.rejectionReason = reason?.trim() || undefined
    offer.decidedAt = new Date().toISOString()
    const order = exampleData.orders.find((item) => item.id === offer.orderId)
    if (order) returnToLeader(order, offer, 'Recusada')
    saveOffers(offers)
    return order ? cloneValue(order) : ({} as ServiceOrder)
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
    await simulateLatency()
    const context = currentAccessContext()
    if (context.profile !== 'lider' && context.profile !== 'gestor') {
      throw new PermissionDeniedError(
        'Apenas o Líder Técnico ou o Gestor pode oferecer uma OS a um parceiro.',
      )
    }
    const order = exampleData.orders.find((item) => item.id === input.orderId)
    if (!order || !canViewOrder(context, order)) {
      throw new Error('Ordem de serviço não encontrada.')
    }
    if (['Concluída', 'Faturada', 'Cancelada'].includes(order.status)) {
      throw new ValidationError('Esta OS já está encerrada — não pode ser oferecida a um parceiro.')
    }
    const member = exampleData.team.find(
      (item) => item.id === input.partnerId && item.active && item.type === 'Parceiro',
    )
    if (!member) throw new ValidationError('Selecione um parceiro externo ativo da Equipe.')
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
    expireDueOffers()
    if (loadOffers().some((item) => item.orderId === order.id && item.status === 'Pendente')) {
      throw new ValidationError('Já existe uma oferta pendente para esta OS.')
    }
    const now = Date.now()
    const offer: PartnerOffer = {
      id: `oferta-${order.id}-${now}`,
      orderId: order.id,
      partnerId: member.id,
      partnerName: member.name,
      value,
      offeredBy: context.userName,
      offeredAt: new Date(now).toISOString(),
      expiresAt: new Date(now + OFFER_WINDOW_MS).toISOString(),
      status: 'Pendente',
    }
    const offers = loadOffers()
    offers.push(offer)
    saveOffers(offers)
    order.history.push({
      id: `${order.id}-H${Date.now()}`,
      date: new Date(now).toISOString(),
      event: `ofereceu a OS ao parceiro externo ${member.name} (resposta em até 2 horas)`,
      author: context.userName,
    })
    // Sino do parceiro: nova oferta recebida (visível só para ele).
    upsertAlert({
      id: `alerta-oferta-recebida-${offer.id}`,
      type: 'Equipe',
      teamProfile: 'parceiro',
      severity: 'info',
      title: `Nova oferta — ${order.id}`,
      description:
        `${context.userName} ofereceu ${order.id} a você. ` +
        `Valor acordado: R$ ${value.toFixed(2).replace('.', ',')}. Responda em até 2 horas.`,
    })
    return cloneValue(offer)
  },

  /**
   * Visão "Meus pagamentos" do parceiro: só entram no valor a receber as OS
   * dele com TODOS os entregáveis obrigatórios validados (relatório, laudos
   * quando aplicável e aceite) e sem validação pendente. As demais aparecem
   * como "em execução / aguardando validação" e não somam.
   */
  async paymentsForPartner(): Promise<PartnerPaymentRow[]> {
    await simulateLatency()
    expireDueOffers()
    const context = currentAccessContext()
    if (context.profile !== 'parceiro') return []
    const accepted = new Map(
      loadOffers()
        .filter((offer) => offer.status === 'Aceita' && offer.partnerId === context.technicianId)
        .map((offer) => [offer.orderId, offer]),
    )
    return cloneValue(
      exampleData.orders
        .filter((order) => order.technicianId === context.technicianId)
        .map((order) => ({
          orderId: order.id,
          clientName: order.clientName,
          location: order.location,
          status: order.status,
          value: accepted.get(order.id)?.value,
          validated: deliverablesComplete(order) && !order.validationPending,
          concludedAt: order.concludedAt,
        }))
        .sort((a, b) => a.orderId.localeCompare(b.orderId)),
    )
  },
}
