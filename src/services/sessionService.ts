import {
  exampleData,
  PROFILE_ROLES,
  type AccessMatrix,
  type ProfileRole,
  type SimulatedUser,
} from '@/data/exampleData'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'

export type { AccessMatrix, ProfileRole, SimulatedUser }
export { PROFILE_ROLES }

const PROFILE_STORAGE_KEY = 'condutiva-fsm-profile'

function isProfileRole(value: string | null): value is ProfileRole {
  return value !== null && PROFILE_ROLES.some((role) => role === value)
}

export const sessionService = {
  async getSelectedProfile(): Promise<ProfileRole> {
    await simulateLatency()
    try {
      const stored = window.localStorage.getItem(PROFILE_STORAGE_KEY)
      return isProfileRole(stored) ? stored : 'gestor'
    } catch {
      return 'gestor'
    }
  },

  async getUser(profile: ProfileRole): Promise<SimulatedUser> {
    await simulateLatency()
    return cloneValue(exampleData.users[profile])
  },

  async selectProfile(profile: ProfileRole): Promise<SimulatedUser> {
    await simulateLatency()
    try {
      window.localStorage.setItem(PROFILE_STORAGE_KEY, profile)
    } catch {
      // A sessão simulada continua funcional mesmo sem armazenamento local.
    }
    return cloneValue(exampleData.users[profile])
  },

  async getAccess(profile: ProfileRole): Promise<AccessMatrix> {
    await simulateLatency()
    return cloneValue(exampleData.access[profile])
  },

  async listProfiles(): Promise<SimulatedUser[]> {
    await simulateLatency()
    return cloneValue(PROFILE_ROLES.map((role) => exampleData.users[role]))
  },
}
