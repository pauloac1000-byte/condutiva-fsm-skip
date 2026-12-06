import { exampleData, type OrderStatus, type Priority, type ServiceOrder } from '@/data/exampleData'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'

export type { OrderStatus, Priority, ServiceOrder }

export interface OrderFilters {
  technicianId?: string
  statuses?: OrderStatus[]
  validationPending?: boolean
}

function findOrder(id: string): ServiceOrder {
  const order = exampleData.orders.find((item) => item.id === id)
  if (!order) throw new Error('Ordem de serviço não encontrada.')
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

export const orderService = {
  async list(filters: OrderFilters = {}): Promise<ServiceOrder[]> {
    await simulateLatency()
    const orders = exampleData.orders.filter((order) => {
      if (filters.technicianId && order.technicianId !== filters.technicianId) return false
      if (filters.statuses && !filters.statuses.includes(order.status)) return false
      if (
        filters.validationPending !== undefined &&
        order.validationPending !== filters.validationPending
      )
        return false
      return true
    })
    return cloneValue(orders)
  },

  async getById(id: string): Promise<ServiceOrder | null> {
    await simulateLatency()
    const order = exampleData.orders.find((item) => item.id === id)
    return order ? cloneValue(order) : null
  },

  async updateStatus(id: string, status: OrderStatus, author: string): Promise<ServiceOrder> {
    await simulateLatency()
    const order = findOrder(id)
    order.status = status
    if (status === 'Concluída') {
      order.concludedAt = new Date().toISOString().slice(0, 10)
    } else if (order.concludedAt) {
      order.concludedAt = undefined
    }
    appendHistory(order, `avançou para ${status}`, author)
    return cloneValue(order)
  },

  async reassign(
    id: string,
    technicianId: string,
    technicianName: string,
    author: string,
  ): Promise<ServiceOrder> {
    await simulateLatency()
    const order = findOrder(id)
    order.technicianId = technicianId
    appendHistory(order, `foi reatribuída para ${technicianName}`, author)
    return cloneValue(order)
  },

  async updatePriority(id: string, priority: Priority, author: string): Promise<ServiceOrder> {
    await simulateLatency()
    const order = findOrder(id)
    order.priority = priority
    appendHistory(order, `teve a prioridade alterada para ${priority}`, author)
    return cloneValue(order)
  },

  async registerExecution(id: string, author: string): Promise<ServiceOrder> {
    await simulateLatency()
    const order = findOrder(id)
    order.status = 'Concluída'
    order.concludedAt = new Date().toISOString().slice(0, 10)
    order.validationPending = true
    appendHistory(order, 'registrou execução; aguardando validação do Líder Técnico', author)
    return cloneValue(order)
  },

  async approveExecution(id: string, author: string): Promise<ServiceOrder> {
    await simulateLatency()
    const order = findOrder(id)
    order.validationPending = false
    appendHistory(order, 'teve a execução do parceiro aprovada', author)
    return cloneValue(order)
  },
}
