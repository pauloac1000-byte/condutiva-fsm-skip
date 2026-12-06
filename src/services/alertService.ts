import { exampleData, type OperationalAlert } from '@/data/exampleData'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'

export type { OperationalAlert }

export const alertService = {
  async list(): Promise<OperationalAlert[]> {
    await simulateLatency()
    return cloneValue([...exampleData.alerts].sort((a, b) => b.date.localeCompare(a.date)))
  },

  async listUnread(): Promise<OperationalAlert[]> {
    await simulateLatency()
    return cloneValue(
      exampleData.alerts
        .filter((alert) => !alert.read)
        .sort((a, b) => b.date.localeCompare(a.date)),
    )
  },

  async markAsRead(id: string): Promise<OperationalAlert> {
    await simulateLatency()
    const alert = exampleData.alerts.find((item) => item.id === id)
    if (!alert) throw new Error('Alerta não encontrado.')
    alert.read = true
    return cloneValue(alert)
  },

  async markAllAsRead(): Promise<void> {
    await simulateLatency()
    exampleData.alerts.forEach((alert) => {
      alert.read = true
    })
  },
}
