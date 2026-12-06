import { exampleData, type ScheduleItem } from '@/data/exampleData'
import { cloneValue, simulateLatency, todayKey } from '@/services/serviceUtils'

export type { ScheduleItem }

export const scheduleService = {
  async listToday(): Promise<ScheduleItem[]> {
    await simulateLatency()
    return cloneValue(exampleData.schedule.filter((item) => item.date === todayKey()))
  },

  async listByTechnician(technicianId: string): Promise<ScheduleItem[]> {
    await simulateLatency()
    return cloneValue(exampleData.schedule.filter((item) => item.technicianId === technicianId))
  },
}
