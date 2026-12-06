import { exampleData, type ScheduleItem } from '@/data/exampleData'
import { currentAccessContext, type AccessContext } from '@/services/accessControl'
import { cloneValue, simulateLatency, todayKey } from '@/services/serviceUtils'

export type { ScheduleItem }

/** A agenda segue a mesma regra das ordens: só o que o perfil pode ver. */
function visibleSchedule(context: AccessContext, items: ScheduleItem[]): ScheduleItem[] {
  switch (context.profile) {
    case 'gestor':
    case 'lider':
      return items
    case 'comercial':
      // Comercial vê os atendimentos das ordens que ele acompanha.
      return items
    case 'tecnico':
    case 'parceiro':
      return items.filter((item) => item.technicianId === context.technicianId)
    default:
      return []
  }
}

export const scheduleService = {
  async listToday(): Promise<ScheduleItem[]> {
    await simulateLatency()
    const context = currentAccessContext()
    const today = exampleData.schedule.filter((item) => item.date === todayKey())
    return cloneValue(visibleSchedule(context, today))
  },

  async listByTechnician(technicianId: string): Promise<ScheduleItem[]> {
    await simulateLatency()
    const context = currentAccessContext()
    // Nenhum perfil consulta a agenda de outro técnico, exceto gestor e líder.
    if (context.profile !== 'gestor' && context.profile !== 'lider') {
      if (context.technicianId !== technicianId) return []
    }
    return cloneValue(
      visibleSchedule(context, exampleData.schedule).filter(
        (item) => item.technicianId === technicianId,
      ),
    )
  },
}
