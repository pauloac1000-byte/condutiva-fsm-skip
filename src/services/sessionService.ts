import { exampleData } from '@/data/demoData'
import {
  PROFILE_ROLES,
  type AccessMatrix,
  type ProfileRole,
  type SimulatedUser,
} from '@/services/domainTypes'
import { currentAccessContext } from '@/services/accessControl'
import { setDemoProfileOverride } from '@/services/authService'
import { cloneValue } from '@/services/serviceUtils'

export type { AccessMatrix, ProfileRole, SimulatedUser }
export { PROFILE_ROLES }

/**
 * Camada de sessão do app. O papel efetivo vem da sessão autenticada
 * (accessControl → collection `user_profiles` no Skip Cloud); o "modo demo"
 * troca o papel dentro da sessão sem novo login, apenas para testes.
 */
export function currentSessionRole(): ProfileRole {
  return currentAccessContext().profile
}

export const sessionService = {
  /** Sessão autenticada do Skip Cloud (PocketBase authStore). */
  get authenticated(): boolean {
    return currentAccessContext().authenticated
  },

  async getSelectedProfile(): Promise<ProfileRole> {
    return currentSessionRole()
  },

  async getUser(profile: ProfileRole): Promise<SimulatedUser> {
    if (profile === currentSessionRole()) {
      const context = currentAccessContext()
      const base = exampleData.users[profile]
      return cloneValue({
        ...base,
        id: context.userId,
        name: context.userName,
        initials: initialsOf(context.userName),
        email: context.userEmail ?? base.email,
        technicianId: context.technicianId,
      })
    }
    // Papel de demo ainda não em vigor: dados de exemplo do papel.
    return cloneValue(exampleData.users[profile])
  },

  async getAccess(profile: ProfileRole): Promise<AccessMatrix> {
    return cloneValue(exampleData.access[profile])
  },

  /** Troca o papel em modo demo (override local da sessão autenticada). */
  async selectProfile(profile: ProfileRole): Promise<SimulatedUser> {
    const authRole = currentAccessContext().authRole
    setDemoProfileOverride(profile === authRole ? null : profile)
    return this.getUser(currentSessionRole())
  },

  async listProfiles(): Promise<SimulatedUser[]> {
    return cloneValue(PROFILE_ROLES.map((role) => exampleData.users[role]))
  },

  async logout(): Promise<void> {
    setDemoProfileOverride(null)
    currentAccessContext().logout?.()
  },
}

function initialsOf(name: string): string {
  const parts = name.trim().split(/\s+/)
  const first = parts[0]?.charAt(0) ?? ''
  const last = parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? '') : ''
  return `${first}${last}`.toUpperCase() || 'U'
}
