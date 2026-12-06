import {
  exampleData,
  type Client,
  type OrderStatus,
  type Priority,
  type ServiceOrder,
  type ServiceType,
} from '@/data/exampleData'
import {
  PermissionDeniedError,
  canViewOrder,
  currentAccessContext,
  requireOrderMutation,
  requirePermission,
  stripFinancial,
  type AccessContext,
} from '@/services/accessControl'
import { ValidationError, clientService, type SuggestedClientData } from '@/services/clientService'
import { cloneValue, simulateLatency, todayKey } from '@/services/serviceUtils'

export type { OrderStatus, Priority, ServiceOrder, ServiceType }

export interface OrderFilters {
  technicianId?: string
  statuses?: OrderStatus[]
  validationPending?: boolean
}

/** Entrada da abertura manual de OS com os dados do cliente JÁ APROVADOS. */
export interface CreateManualOrderInput {
  type: ServiceType
  description: string
  value?: number
  /** Dados aprovados no painel "Aprovar dados sugeridos" do autocomplete. */
  approvedClient: SuggestedClientData
}

function findVisibleOrder(id: string, context: AccessContext): ServiceOrder {
  const order = exampleData.orders.find((item) => item.id === id)
  if (!order) throw new Error('Ordem de serviço não encontrada.')
  if (!canViewOrder(context, order)) {
    throw new PermissionDeniedError('Esta ordem de serviço não está disponível para o seu perfil.')
  }
  return order
}

function appendHistory(order: ServiceOrder, event: string, author: string): void {
  order.history.push({
    id: `${order.id}-H${Date.now()}`,
    date: new Date().toISOString(),
    event,
    author,
  })
}

function inferServiceType(title: string): ServiceType {
  const titleLower = title.toLowerCase()
  if (titleLower.includes('sensor')) return 'Instalação de Sensores'
  if (titleLower.includes('painel') || titleLower.includes('nr-10'))
    return 'Manutenção de Painel Elétrico'
  if (
    titleLower.includes('automação') ||
    titleLower.includes('supervisório') ||
    titleLower.includes('telemetria')
  )
    return 'Comissionamento de Automação'
  if (titleLower.includes('calibra')) return 'Calibração'
  return 'Laudo Técnico'
}

function nextOrderId(): string {
  const maxNumber = exampleData.orders.reduce((max, order) => {
    const match = order.id.match(/(\d+)$/)
    return match ? Math.max(max, Number(match[1])) : max
  }, 0)
  return `OS-2024-${String(maxNumber + 1).padStart(3, '0')}`
}

export const orderService = {
  async list(filters: OrderFilters = {}): Promise<ServiceOrder[]> {
    await simulateLatency()
    const context = currentAccessContext()
    const orders = exampleData.orders.filter((order) => {
      if (!canViewOrder(context, order)) return false
      if (filters.technicianId && order.technicianId !== filters.technicianId) return false
      if (filters.statuses && !filters.statuses.includes(order.status)) return false
      if (
        filters.validationPending !== undefined &&
        order.validationPending !== filters.validationPending
      )
        return false
      return true
    })
    return cloneValue(orders).map((order) => stripFinancial(order, context))
  },

  async getById(id: string): Promise<ServiceOrder | null> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = exampleData.orders.find((item) => item.id === id)
    if (!order || !canViewOrder(context, order)) return null
    return stripFinancial(cloneValue(order), context)
  },

  async updateStatus(id: string, status: OrderStatus, author: string): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = findVisibleOrder(id, context)
    requireOrderMutation(context, order, 'alterar o status de')
    order.status = status
    if (status === 'Concluída') {
      order.concludedAt = new Date().toISOString().slice(0, 10)
    } else if (order.concludedAt) {
      order.concludedAt = undefined
    }
    appendHistory(order, `avançou para ${status}`, author)
    return stripFinancial(cloneValue(order), context)
  },

  async reassign(
    id: string,
    technicianId: string,
    technicianName: string,
    author: string,
  ): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = findVisibleOrder(id, context)
    requirePermission(context, 'canReassign', 'reatribuir ordens de serviço')
    requireOrderMutation(context, order, 'reatribuir')
    order.technicianId = technicianId
    appendHistory(order, `foi reatribuída para ${technicianName}`, author)
    return stripFinancial(cloneValue(order), context)
  },

  async updatePriority(id: string, priority: Priority, author: string): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = findVisibleOrder(id, context)
    requirePermission(context, 'canChangePriority', 'alterar a prioridade de ordens')
    requireOrderMutation(context, order, 'alterar a prioridade de')
    order.priority = priority
    appendHistory(order, `teve a prioridade alterada para ${priority}`, author)
    return stripFinancial(cloneValue(order), context)
  },

  async registerExecution(id: string, author: string): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = findVisibleOrder(id, context)
    requireOrderMutation(context, order, 'registrar execução em')
    order.status = 'Concluída'
    order.concludedAt = new Date().toISOString().slice(0, 10)
    order.validationPending = true
    appendHistory(order, 'registrou execução; aguardando validação do Líder Técnico', author)
    return stripFinancial(cloneValue(order), context)
  },

  async approveExecution(id: string, author: string): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = findVisibleOrder(id, context)
    requirePermission(context, 'canValidatePartner', 'aprovar execução de parceiros')
    requireOrderMutation(context, order, 'aprovar a execução de')
    order.validationPending = false
    appendHistory(order, 'teve a execução do parceiro aprovada', author)
    return stripFinancial(cloneValue(order), context)
  },

  /**
   * Abre uma OS manualmente, gravando nela os dados do cliente e da planta
   * JÁ APROVADOS no painel "Aprovar dados sugeridos" do autocomplete.
   * A gravação só acontece aqui — depois da aprovação explícita de quem
   * elabora o cadastro (Gestor ou Comercial).
   */
  async createManual(input: CreateManualOrderInput): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    if (context.profile !== 'gestor' && context.profile !== 'comercial') {
      throw new PermissionDeniedError(
        'Apenas o Gestor ou o Comercial pode abrir uma ordem de serviço.',
      )
    }
    if (!input.approvedClient) {
      throw new ValidationError(
        'Aprove os dados do cliente no painel de revisão antes de gravar a OS.',
      )
    }

    const approved = input.approvedClient
    const client = clientService.findById(approved.clientId)
    const plant =
      approved.plantId && client
        ? clientService.plantsByClient(client.id).find((p) => p.id === approved.plantId)
        : undefined

    const today = todayKey()
    const deadline = new Date()
    deadline.setHours(12, 0, 0, 0)
    deadline.setDate(deadline.getDate() + 15)
    const deadlineKey = [
      deadline.getFullYear(),
      String(deadline.getMonth() + 1).padStart(2, '0'),
      String(deadline.getDate()).padStart(2, '0'),
    ].join('-')

    const orderId = nextOrderId()
    const order: ServiceOrder = {
      id: orderId,
      clientId: client?.id ?? '',
      type: input.type,
      status: 'Aberta',
      priority: 'Média',
      openedAt: today,
      deadline: deadlineKey,
      value: input.value ?? 0,
      location: plant
        ? `${plant.city}/${plant.state}`
        : client
          ? `${client.city}/${client.state}`
          : 'Local a definir',
      clientName: approved.clientName,
      clientCnpj: approved.cnpj,
      clientErpCode: approved.erpCode,
      plantId: approved.plantId,
      plantName: approved.plantName,
      plantAddress: approved.plantAddress,
      description: input.description,
      internalNotes: `Cliente e planta aprovados no cadastro por ${context.userName}.`,
      validationPending: false,
      history: [
        {
          id: `${orderId}-H1`,
          date: new Date().toISOString(),
          event: 'foi aberta com os dados do cliente aprovados no cadastro',
          author: context.userName,
        },
      ],
    }
    exampleData.orders.push(order)
    return stripFinancial(cloneValue(order), context)
  },

  /**
   * Abre uma OS a partir de uma proposta comercial.
   * Permitido apenas para o Comercial (nas próprias propostas) e para o Gestor.
   */
  async createFromProposal(proposalId: string, author: string): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    if (context.profile !== 'comercial' && context.profile !== 'gestor') {
      throw new PermissionDeniedError(
        'Apenas o Comercial pode abrir ordens de serviço a partir de propostas.',
      )
    }
    const proposal = exampleData.proposals.find((item) => item.id === proposalId)
    if (!proposal) throw new Error('Proposta não encontrada.')
    if (context.profile === 'comercial' && proposal.owner !== context.userName) {
      throw new PermissionDeniedError('Você só pode abrir OS a partir das suas próprias propostas.')
    }
    const client: Client | undefined = exampleData.clients.find(
      (item) => item.id === proposal.clientId,
    )
    const today = todayKey()
    const deadline = new Date()
    deadline.setHours(12, 0, 0, 0)
    deadline.setDate(deadline.getDate() + 15)
    const deadlineKey = [
      deadline.getFullYear(),
      String(deadline.getMonth() + 1).padStart(2, '0'),
      String(deadline.getDate()).padStart(2, '0'),
    ].join('-')
    const orderId = nextOrderId()
    const order: ServiceOrder = {
      id: orderId,
      clientId: proposal.clientId,
      type: inferServiceType(proposal.title),
      status: 'Aberta',
      priority: 'Média',
      openedAt: today,
      deadline: deadlineKey,
      value: proposal.value,
      location: client ? `${client.city}/${client.state}` : 'Local a definir',
      description: `OS aberta a partir da proposta ${proposal.id} — ${proposal.title}.`,
      internalNotes: `Aberta a partir da proposta ${proposal.id} pelo Comercial.`,
      validationPending: false,
      history: [
        {
          id: `${orderId}-H1`,
          date: new Date().toISOString(),
          event: 'foi aberta',
          author,
        },
      ],
    }
    exampleData.orders.push(order)
    return stripFinancial(cloneValue(order), context)
  },
}
