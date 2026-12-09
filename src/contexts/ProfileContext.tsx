import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

import pb from '@/lib/pocketbase/client'
import { authService, friendlyAuthError, hasStoredSession } from '@/services/authService'
import { restoreSession, type AccessContext } from '@/services/accessControl'
import {
  sessionService,
  type AccessMatrix,
  type ProfileRole,
  type SimulatedUser,
} from '@/services/sessionService'

export type DashboardPeriod = 7 | 30 | 90

interface ProfileContextValue {
  /** Papel efetivo (modo demo quando ativo, senão o papel do login). */
  profile: ProfileRole
  /** Papel real do usuário autenticado na collection `user_profiles`. */
  authRole: ProfileRole
  user: SimulatedUser | null
  access: AccessMatrix | null
  period: DashboardPeriod
  loading: boolean
  authenticated: boolean
  login: (email: string, password: string) => Promise<void>
  logout: () => void
  requestPasswordReset: (email: string) => Promise<void>
  /** Troca o papel em modo demo (apenas para testes, sem novo login). */
  setProfile: (profile: ProfileRole) => Promise<void>
  setPeriod: (period: DashboardPeriod) => void
}

const ProfileContext = createContext<ProfileContextValue | null>(null)

/** Papel de fallback enquanto a sessão carrega (evita telas piscarem). */
const FALLBACK_ROLE: ProfileRole = 'gestor'

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [context, setContext] = useState<AccessContext | null>(null)
  const [period, setPeriod] = useState<DashboardPeriod>(30)
  const [loading, setLoading] = useState(true)

  const loadContext = useCallback(async () => {
    try {
      const restored = await restoreSession()
      setContext(restored)
    } catch {
      // Sem sessão válida: segue como não autenticado.
      setContext(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadContext()
    // Logout em outra aba (authStore local) também derruba a sessão aqui.
    return pb.authStore.onChange(() => {
      // Token vencido sem sinal não derruba a sessão: só a limpeza da sessão guardada (logout/401) desloga.
      if (!hasStoredSession()) setContext(null)
    })
  }, [loadContext])

  const [user, setUser] = useState<SimulatedUser | null>(null)

  useEffect(() => {
    let active = true
    if (!context) {
      setUser(null)
      return
    }
    void sessionService
      .getUser(context.profile)
      .then((value) => {
        if (active) setUser(value)
      })
      .catch(() => {
        if (active) setUser(null)
      })
    return () => {
      active = false
    }
  }, [context])

  const login = useCallback(async (email: string, password: string) => {
    try {
      await authService.login(email, password)
      const restored = await restoreSession()
      setContext(restored)
    } catch (error) {
      throw new Error(friendlyAuthError(error))
    }
  }, [])

  const logout = useCallback(() => {
    authService.logout()
    setContext(null)
    setUser(null)
  }, [])

  const requestPasswordReset = useCallback(async (email: string) => {
    try {
      await authService.requestPasswordReset(email)
    } catch (error) {
      throw new Error(friendlyAuthError(error))
    }
  }, [])

  const setProfile = useCallback(async (profile: ProfileRole) => {
    await sessionService.selectProfile(profile)
    const restored = await restoreSession()
    setContext(restored)
  }, [])

  const value = useMemo<ProfileContextValue>(() => {
    const role: ProfileRole = context?.profile ?? FALLBACK_ROLE
    return {
      profile: role,
      authRole: context?.authRole ?? role,
      user,
      access: context?.access ?? null,
      period,
      loading,
      authenticated: Boolean(context?.authenticated),
      login,
      logout,
      requestPasswordReset,
      setProfile,
      setPeriod,
    }
  }, [context, user, period, loading, login, logout, requestPasswordReset, setProfile])

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>
}

export function useProfile(): ProfileContextValue {
  const ctx = useContext(ProfileContext)
  if (!ctx) throw new Error('useProfile deve ser usado dentro de ProfileProvider.')
  return ctx
}
