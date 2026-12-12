/**
 * Fila de conferência do Líder Técnico (regra do pedido): as OS "Concluída"
 * com validação pendente são conferidas entregável por entregável — validar
 * cada um ou devolver a OS com motivo obrigatório (volta ao técnico como
 * "Em execução"). Quando TODOS os entregáveis estão validados, a conferência
 * termina e a OS recebe o selo "Validada" (validationPending=false), com
 * registro (data/hora/usuário) do envio do relatório, dos laudos e do aceite
 * ao contato da planta cadastrado (registro no sistema — não há backend de
 * e-mail neste projeto).
 *
 * Aval do Gestor: opcional e NÃO bloqueia o fechamento — o Líder compartilha
 * a conferência e pede aval; o Gestor dá aval ou registra ressalva.
 *
 * Permissões: o Líder Técnico confere (inclusive a própria OS) e o Gestor
 * também valida; Técnico e Parceiro Externo não acessam a conferência.
 * WhatsApp/print/foto de mensagem seguem proibidos como aceite (regra do
 * orderAcceptance — preservada; nada aqui altera esse fluxo).
 */
import { exampleData } from '@/data/exampleData'
import type { AcceptanceRecord, OrderReviewRecord, ServiceOrder } from '@/data/exampleData'
import {
  PermissionDeniedError,
  canViewOrder,
  currentAccessContext,
  type AccessContext,
} from '@/services/accessControl'
import { ValidationError } from '@/services/clientService'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'
import { deliverableItemsFor, orderDeliverablesService } from '@/services/orderDeliverables'

/** Item da fila de conferência (Concluída com validação pendente) do Líder/Gestor. */
export interface ReviewQueueItem {
  id: string
  clientName: string
  plantName?: string
  type?: string
  /** Quantidade de entregáveis já validados. */
  validated: number
  /** Total de entregáveis exigidos na OS. */
  total: number
  /** Aceite por e-mail = RISCO MAIOR (regra permanente). */
  emailRisk: boolean
  /** Aceite por e-mail ainda aguardando aprovação do Líder. */
  emailPendingApproval: boolean
  openedAt?: string
  deadline?: string
}

function requireReviewer(context: AccessContext): void {
  if (context.profile !== 'lider' && context.profile !== 'gestor') {
    throw new PermissionDeniedError(
      'Apenas o Líder Técnico ou o Gestor acessa a conferência das OS.',
    )
  }
}

function rawOrder(orderId: string): ServiceOrder {
  const order = exampleData.orders.find((item) => item.id === orderId)
  if (!order) throw new Error('Ordem de serviço não encontrada.')
  return order
}

function appendHistory(order: ServiceOrder, event: string, author: string): void {
  order.history.push({
    id: `${order.id}-R${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    date: new Date().toISOString(),
    event,
    author,
  })
}

/** O aceite por e-mail é RISCO MAIOR: pendente ou aprovado, continua destacado. */
export function emailAcceptanceRisk(order: ServiceOrder): {
  risk: boolean
  pendingApproval: boolean
} {
  const emails = (order.acceptanceHistory ?? []).filter((item) => item.method === 'email')
  return {
    risk: emails.length > 0,
    pendingApproval: emails.some((item) => item.emailApproval === 'pendente'),
  }
}

function toQueueItem(order: ServiceOrder): ReviewQueueItem {
  const items = deliverableItemsFor(order)
  const risk = emailAcceptanceRisk(order)
  return {
    id: order.id,
    clientName: order.clientName ?? 'Cliente não informado',
    plantName: order.plantName,
    type: order.type,
    validated: items.filter((item) => item.status === 'Validado').length,
    total: items.length,
    emailRisk: risk.risk,
    emailPendingApproval: risk.pendingApproval,
    openedAt: order.openedAt,
    deadline: order.deadline,
  }
}

/**
 * Selo "Validada": com TODOS os entregáveis validados e a OS concluída com
 * validação pendente, encerra a conferência (validationPending=false) e
 * registra o envio do relatório, dos laudos e do aceite ao contato da planta
 * (data/hora/usuário no registro da OS).
 */
function tryAutoClose(order: ServiceOrder, context: AccessContext): boolean {
  if (order.status !== 'Concluída' || !order.validationPending) return false
  const items = deliverableItemsFor(order)
  if (items.length === 0 || !items.every((item) => item.status === 'Validado')) return false
  const plant = exampleData.plants.find((item) => item.id === order.plantId)
  const recipientEmail = plant?.contactEmail?.trim() || 'contato-nao-cadastrado@planta.local'
  const nowIso = new Date().toISOString()
  const review: OrderReviewRecord = (order.review ??= {})
  review.concludedAt = nowIso
  review.concludedBy = context.userName
  review.documentsSentAt = nowIso
  review.documentsSentTo = recipientEmail
  review.documentsSentBy = context.userName
  review.documents = items.map((item) => item.label)
  order.validationPending = false
  order.concludedAt = nowIso
  appendHistory(
    order,
    `concluiu a conferência: todos os entregáveis validados; enviou relatório, laudos e aceite` +
      ` ao contato da planta (${recipientEmail}) — envio registrado no sistema`,
    context.userName,
  )
  return true
}

/**
 * Dados de exemplo para a fila: garante ao menos uma OS "Concluída" com
 * validação pendente, entregáveis anexados e um aceite por e-mail pendente
 * (risco maior destacado). Idempotente: só semeia quando nenhuma OS está na
 * fila de conferência.
 */
let demoSeeded = false
export function ensureDemoReviewOrders(): void {
  if (demoSeeded) return
  demoSeeded = true
  const orders = exampleData.orders
  if (orders.some((order) => order.status === 'Concluída' && order.validationPending)) return
  const candidate =
    orders.find(
      (order) =>
        !(order.status === 'Concluída' && !order.validationPending) && Boolean(order.technicianId),
    ) ?? orders.find((order) => order.status !== 'Concluída' || order.validationPending)
  if (!candidate) return
  const author = exampleData.users.tecnico.name
  const nowIso = new Date().toISOString()
  const stored = (candidate.deliverableItems ??= {})
  for (const item of deliverableItemsFor(candidate)) {
    if (item.status === 'Pendente') {
      stored[item.id] = { status: 'Anexado', attachedBy: author, attachedAt: nowIso }
    }
  }
  candidate.status = 'Concluída'
  candidate.validationPending = true
  const plant = exampleData.plants.find((item) => item.id === candidate.plantId)
  const recipientEmail = plant?.contactEmail?.trim() || 'contato.planta@exemplo.com.br'
  const history = (candidate.acceptanceHistory ??= [])
  if (!history.some((item) => item.method === 'email')) {
    const record: AcceptanceRecord = {
      id: `ace-${candidate.id.toLowerCase()}-demo`,
      method: 'email',
      collectedBy: author,
      collectedAt: nowIso,
      timestamp: nowIso,
      locationText: 'Localização não disponível',
      emailReason: 'Responsável ausente no atendimento; aceite solicitado por e-mail.',
      recipientEmail,
      emailToken: `aceite-${candidate.id.toLowerCase()}-demo`,
      documents: ['Relatório de serviço'],
      documentsHash: 'demo-v1',
      emailApproval: 'pendente',
    }
    history.push(record)
  }
  appendHistory(
    candidate,
    'enviou a OS para conferência: checklist completo e entregáveis anexados',
    author,
  )
}

export const reviewService = {
  /**
   * Fila de conferência do Líder Técnico/Gestor: OS "Concluída" com validação
   * pendente. Técnico e Parceiro Externo não acessam (erro de permissão).
   */
  async queue(): Promise<ReviewQueueItem[]> {
    await simulateLatency()
    ensureDemoReviewOrders()
    const context = currentAccessContext()
    requireReviewer(context)
    return cloneValue(
      exampleData.orders
        .filter(
          (order) =>
            order.status === 'Concluída' && order.validationPending && canViewOrder(context, order),
        )
        .map(toQueueItem),
    )
  },

  /**
   * Valida um entregável na conferência (alçada do Líder — inclusive na
   * própria OS — e do Gestor). Com todos validados, aplica o selo "Validada".
   */
  async validateDeliverable(orderId: string, itemId: string): Promise<{ closed: boolean }> {
    await simulateLatency()
    const context = currentAccessContext()
    requireReviewer(context)
    await orderDeliverablesService.validateItem(orderId, itemId)
    const order = rawOrder(orderId)
    const closed = tryAutoClose(order, context)
    return { closed }
  },

  /**
   * Devolve um entregável com motivo OBRIGATÓRIO: a OS volta ao técnico no
   * status "Em execução" (transição do serviço de entregáveis; a justificativa
   * fica guardada no item devolvido).
   */
  async returnDeliverable(orderId: string, itemId: string, reason: string): Promise<void> {
    await simulateLatency()
    const context = currentAccessContext()
    requireReviewer(context)
    if (!reason.trim()) {
      throw new ValidationError('Informe o motivo da devolução.')
    }
    await orderDeliverablesService.returnItem(orderId, itemId, reason)
  },

  /**
   * Aval do Gestor (OPCIONAL): o Líder compartilha a conferência e pede aval.
   * Não bloqueia o fechamento automático da OS.
   */
  async requestManagerAssessment(orderId: string): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    requireReviewer(context)
    if (context.profile !== 'lider') {
      throw new PermissionDeniedError('Apenas o Líder Técnico pede o aval do Gestor.')
    }
    const order = rawOrder(orderId)
    if (!(order.status === 'Concluída' && order.validationPending)) {
      throw new ValidationError(
        'O aval do Gestor só pode ser pedido com a OS na fila de conferência.',
      )
    }
    const review: OrderReviewRecord = (order.review ??= {})
    review.managerReview ??= {
      requestedAt: new Date().toISOString(),
      requestedBy: context.userName,
    }
    review.managerReview.requestedAt = new Date().toISOString()
    review.managerReview.requestedBy = context.userName
    review.managerReview.givenAt = undefined
    review.managerReview.givenBy = undefined
    review.managerReview.comment = undefined
    appendHistory(
      order,
      'compartilhou a conferência com o Gestor e pediu aval (opcional — não bloqueia a conclusão)',
      context.userName,
    )
    return cloneValue(order)
  },

  /** O Gestor dá aval ou registra ressalva (opcional, não bloqueia). */
  async giveAssessment(
    orderId: string,
    decision: 'aval' | 'ressalva',
    comment?: string,
  ): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    requireReviewer(context)
    if (context.profile !== 'gestor') {
      throw new PermissionDeniedError('Apenas o Gestor dá o aval da conferência.')
    }
    const order = rawOrder(orderId)
    if (!order.review?.managerReview) {
      throw new ValidationError('O Líder Técnico ainda não pediu o aval do Gestor.')
    }
    const trimmed = comment?.trim() ?? ''
    if (decision === 'ressalva' && !trimmed) {
      throw new ValidationError('Descreva a ressalva do Gestor.')
    }
    const review: OrderReviewRecord = (order.review ??= {})
    review.managerReview ??= { requestedAt: new Date().toISOString(), requestedBy: '—' }
    review.managerReview.givenAt = new Date().toISOString()
    review.managerReview.givenBy = context.userName
    review.managerReview.comment = decision === 'aval' ? trimmed || undefined : trimmed
    appendHistory(
      order,
      decision === 'aval'
        ? 'deu aval à conferência do Líder Técnico'
        : `registrou ressalva na conferência: ${trimmed}`,
      context.userName,
    )
    return cloneValue(order)
  },
}
