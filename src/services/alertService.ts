import { exampleData, type OperationalAlert } from '@/data/exampleData'
import { currentAccessContext } from '@/services/accessControl'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'

export type { OperationalAlert }

/**
 * Alertas visíveis por perfil:
 * - gestor e lider: todos (operação e estoque são da alçada deles)
 * - tecnico e parceiro: apenas os que citam as próprias ordens (SLA/garantia)
 * - comercial: apenas os de SLA das ordens que ele acompanha
 */
function visibleAlerts(profile: string): OperationalAlert[] {
  const all = [...exampleData.alerts].sort((a, b) => b.date.localeCompare(a.date))
  if (profile === 'gestor' || profile === 'lider') return all
  const myOrderIds = new Set(
    exampleData.orders
      .filter((order) => order.technicianId === exampleData.users[profile].technicianId)
      .map((order) => order.id),
  )
  const relatedOrders = new Set(
    exampleData.orders
      .filter((order) =>
        order.history.some((entry) => entry.author === exampleData.users[profile].name),
      )
      .map((order) => order.id),
  )
  return all.filter((alert) => {
    const orderInTitle = [...myOrderIds, ...relatedOrders].find((orderId) =>
      alert.title.includes(orderId),
    )
    if (profile === 'comercial') {
      return alert.type === 'SLA' && orderInTitle !== undefined
    }
    return orderInTitle !== undefined
  })
}

export const alertService = {
  async list(): Promise<OperationalAlert[]> {
    await simulateLatency()
    const context = currentAccessContext()
    return cloneValue(visibleAlerts(context.profile))
  },

  async listUnread(): Promise<OperationalAlert[]> {
    await simulateLatency()
    const context = currentAccessContext()
    return cloneValue(visibleAlerts(context.profile).filter((alert) => !alert.read))
  },

  async markAsRead(id: string): Promise<OperationalAlert> {
    await simulateLatency()
    const context = currentAccessContext()
    const alert = visibleAlerts(context.profile).find((item) => item.id === id)
    if (!alert) throw new Error('Alerta não encontrado ou sem permissão para alterá-lo.')
    alert.read = true
    return cloneValue(alert)
  },

  async markAllAsRead(): Promise<void> {
    await simulateLatency()
    const context = currentAccessContext()
    visibleAlerts(context.profile).forEach((alert) => {
      alert.read = true
    })
  },
}
