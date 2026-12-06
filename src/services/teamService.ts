import { exampleData, type Technician } from '@/data/exampleData'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'

export type { Technician }

export const teamService = {
  async list(): Promise<Technician[]> {
    await simulateLatency()
    return cloneValue(exampleData.technicians)
  },

  async listAvailable(): Promise<Technician[]> {
    await simulateLatency()
    return cloneValue(exampleData.technicians.filter((technician) => technician.utilization < 90))
  },

  async getById(id: string): Promise<Technician | null> {
    await simulateLatency()
    const technician = exampleData.technicians.find((item) => item.id === id)
    return technician ? cloneValue(technician) : null
  },

  async getUtilization(): Promise<
    Array<{ technicianId: string; name: string; utilization: number }>
  > {
    await simulateLatency()
    return cloneValue(
      exampleData.technicians.map(({ id, name, utilization }) => ({
        technicianId: id,
        name,
        utilization,
      })),
    )
  },
}
