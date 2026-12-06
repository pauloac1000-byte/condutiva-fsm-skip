import { exampleData, type Client } from '@/data/exampleData'
import { currentAccessContext } from '@/services/accessControl'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'

export type { Client }

/**
 * Clientes visíveis por perfil:
 * - gestor e lider: carteira completa (operação precisa do contexto do cliente)
 * - comercial: carteira completa (é o dono da relação comercial)
 * - tecnico e parceiro: apenas os clientes das ordens atribuídas a eles
 */
function visibleClients(profile: 'gestor' | 'lider' | 'comercial' | 'tecnico' | 'parceiro') {
  if (profile === 'tecnico' || profile === 'parceiro') {
    const technicianId = exampleData.users[profile].technicianId
    const myOrders = exampleData.orders.filter((order) => order.technicianId === technicianId)
    const clientIds = new Set(myOrders.map((order) => order.clientId))
    return exampleData.clients.filter((client) => clientIds.has(client.id))
  }
  return exampleData.clients
}

export const clientService = {
  async list(): Promise<Client[]> {
    await simulateLatency()
    const context = currentAccessContext()
    return cloneValue(visibleClients(context.profile))
  },

  async getById(id: string): Promise<Client | null> {
    await simulateLatency()
    const context = currentAccessContext()
    const client = visibleClients(context.profile).find((item) => item.id === id)
    return client ? cloneValue(client) : null
  },
}
