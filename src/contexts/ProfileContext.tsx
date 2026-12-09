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
import {
  authService,
  friendlyAuthError,
  hasStoredSession,
  isDeviceOffline,
  isNetworkFailure,
  isSessionRejected,
} from '@/services/authService'
import { restoreSession, sessionResolution, type AccessContext } from '@/services/accessControl'
import { clearPin, pinExists, pinLocked, resetPinAttempts } from '@/services/pinService'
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
  /**
   * Sessão guardada no aparelho exige o PIN para abrir offline (PIN correto
   * restaura a sessão; PIN errado 5 vezes bloqueia até reconectar).
   */
  pinGate: boolean
  /** PIN correto/biometria confirmada: restaura a sessão offline já validada. */
  unlockOfflineSession: () => Promise<void>
  /** Reconexão ok (PIN válido ou login normal): zera o bloqueio do PIN. */
  noteReconnected: () => void
}

const ProfileContext = createContext<ProfileContextValue | null>(null)

/** Papel de fallback enquanto a sessão carrega (evita telas piscarem). */
const FALLBACK_ROLE: ProfileRole = 'gestor'

export function ProfileProvider({ children }: { children: ReactNode }) {
  const [context, setContext] = useState<AccessContext | null>(null)
  const [period, setPeriod] = useState<DashboardPeriod>(30)
  const [loading, setLoading] = useState(true)
  const [pinGate, setPinGate] = useState(false)

  const loadContext = useCallback(async () => {
    try {
      const restored = await restoreSession()
      setContext(restored)
      // Sessão validada pelo servidor (ou offline sem PIN) abre direto; quando a
      // sessão só pôde ser aberta com dados do aparelho E já existe PIN criado,
      // exigimos o PIN — destravar restaura exatamente esta sessão.
      setPinGate(sessionResolution() === 'offline' && pinExists())
    } catch (error) {
      if (hasStoredSession() && pinExists() && isNetworkFailure(error)) {
        // Sem papel guardado no aparelho + PIN existente: destravar com PIN.
        setContext(null)
        setPinGate(true)
      } else {
        // Sem sessão válida: segue como não autenticado (tela de login).
        setContext(null)
        setPinGate(false)
      }
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadContext()
    // Logout em outra aba (authStore local) também derruba a sessão aqui.
    return pb.authStore.onChange(() => {
      // Token vencido sem sinal não derruba a sessão: só a limpeza da sessão guardada (logout/401) desloga.
      if (!hasStoredSession()) {
        setContext(null)
        setPinGate(false)
      }
    })
  }, [loadContext])

  // Ao voltar o sinal com o portão ativo: 401 real derruba a sessão (volta ao login);
  // reconexão bem-sucedida renova a sessão sozinha e o PIN segue válido.
  useEffect(() => {
    if (!pinGate) return
    function tryReconnect() {
      if (!hasStoredSession()) return
      void authService
        .resolveStoredSession()
        .then(() => {
          if (pinLocked()) resetPinAttempts()
          return restoreSession()
        })
        .then((restored) => {
          if (restored) {
            setContext(restored)
            setPinGate(false)
          }
        })
        .catch((error) => {
          if (isSessionRejected(error)) {
            clearPin()
            setPinGate(false)
          }
          // Falha de rede de novo: segue aguardando reconexão.
        })
    }
    window.addEventListener('online', tryReconnect)
    const interval = window.setInterval(tryReconnect, 15000)
    return () => {
      window.removeEventListener('online', tryReconnect)
      window.clearInterval(interval)
    }
  }, [pinGate])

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
      // Login válido com sinal: o contador de erros do PIN começa zerado.
      resetPinAttempts()
      const restored = await restoreSession()
      setContext(restored)
      setPinGate(false)
    } catch (error) {
      throw new Error(friendlyAuthError(error))
    }
  }, [])

  const unlockOfflineSession = useCallback(async () => {
    try {
      const restored = await restoreSession()
      setContext(restored)
      setPinGate(false)
    } catch (error) {
      if (isSessionRejected(error)) throw error
      // Sem sinal E sem papel guardado utilizável: a sessão offline não pôde
      // ser restaurada — volta ao login normal com mensagem clara.
      setPinGate(false)
      throw new Error(
        'Não foi possível abrir a sessão offline deste aparelho. Conecte-se à internet e entre com e-mail e senha.',
      )
    }
  }, [])

  const noteReconnected = useCallback(() => {
    resetPinAttempts()
  }, [])

  const logout = useCallback(() => {
    authService.logout()
    clearPin()
    setContext(null)
    setUser(null)
    setPinGate(false)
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
      pinGate,
      unlockOfflineSession,
      noteReconnected,
    }
  }, [
    context,
    user,
    period,
    loading,
    login,
    logout,
    requestPasswordReset,
    setProfile,
    pinGate,
    unlockOfflineSession,
    noteReconnected,
  ])

  return <ProfileContext.Provider value={value}>{children}</ProfileContext.Provider>
}

export function useProfile(): ProfileContextValue {
  const ctx = useContext(ProfileContext)
  if (!ctx) throw new Error('useProfile deve ser usado dentro de ProfileProvider.')
  return ctx
}

/** Indica se a tela de login normal deve aparecer (rede disponível ou sem PIN). */
export { isDeviceOffline }
