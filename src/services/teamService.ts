import { exampleData, type Technician } from '@/data/exampleData'
import { currentAccessContext, type AccessContext } from '@/services/accessControl'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'

export type { Technician }

/**
 * A equipe visível depende do perfil:
 * - gestor e lider: equipe completa (internos e parceiros)
 * - tecnico/parceiro/comercial: somente a própria referência (quando houver)
 */
function visibleTechnicians(context: AccessContext): Technician[] {
  if (context.profile === 'gestor' || context.profile === 'lider') {
    return exampleData.technicians
  }
  if (!context.technicianId) return []
  return exampleData.technicians.filter((technician) => technician.id === context.technicianId)
}

export const teamService = {
  async list(): Promise<Technician[]> {
    await simulateLatency()
    const context = currentAccessContext()
    return cloneValue(visibleTechnicians(context))
  },

  async listAvailable(): Promise<Technician[]> {
    await simulateLatency()
    const context = currentAccessContext()
    if (context.profile !== 'gestor' && context.profile !== 'lider') {
      return []
    }
    return cloneValue(exampleData.technicians.filter((technician) => technician.utilization < 90))
  },

  async getById(id: string): Promise<Technician | null> {
    await simulateLatency()
    const context = currentAccessContext()
    const technician = visibleTechnicians(context).find((item) => item.id === id)
    return technician ? cloneValue(technician) : null
  },

  async getUtilization(): Promise<
    Array<{ technicianId: string; name: string; utilization: number }>
  > {
    await simulateLatency()
    const context = currentAccessContext()
    return cloneValue(
      visibleTechnicians(context).map(({ id, name, utilization }) => ({
        technicianId: id,
        name,
        utilization,
      })),
    )
  },
}
