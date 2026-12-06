import { exampleData, type Client } from '@/data/exampleData'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'

export type { Client }

export const clientService = {
  async list(): Promise<Client[]> {
    await simulateLatency()
    return cloneValue(exampleData.clients)
  },

  async getById(id: string): Promise<Client | null> {
    await simulateLatency()
    const client = exampleData.clients.find((item) => item.id === id)
    return client ? cloneValue(client) : null
  },
}
