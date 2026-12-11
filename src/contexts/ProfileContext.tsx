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
import { clearLock, isAppLocked, lockApp, restoreLockedSession } from '@/services/lockSession'
import {
  activatePinOwner,
  clearPin,
  currentSessionUserId,
  pinExists,
  pinLocked,
  resetPinAttempts,
} from '@/services/pinService'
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
      // Portão de PIN só com o aparelho REALMENTE sem internet: quando a sessão
      // só pôde ser aberta com dados guardados por falta de sinal E já existe
      // PIN criado, exigimos o PIN. Com internet, falha de renovação não abre
      // o portão — a sessão guardada é mantida e o carregamento segue normal.
      setPinGate(isDeviceOffline() && sessionResolution() === 'offline' && pinExists())
    } catch {
      if (isDeviceOffline() && hasStoredSession() && pinExists()) {
        // Sem sinal, sem papel guardado utilizável + PIN existente: destravar com PIN.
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

  // Mudança de conexão reavalia as rotas: app travado pelo "Sair" + internet
  // de volta → a tela de PIN dá lugar ao login normal com e-mail/senha.
  const [, setConnectionTick] = useState(0)
  useEffect(() => {
    const bump = () => setConnectionTick((t) => t + 1)
    window.addEventListener('online', bump)
    window.addEventListener('offline', bump)
    return () => {
      window.removeEventListener('online', bump)
      window.removeEventListener('offline', bump)
    }
  }, [])

  // Ao voltar o sinal com o portão ativo: 401 real derruba a sessão (volta ao login);
  // reconexão bem-sucedida renova a sessão sozinha e o PIN segue válido.
  useEffect(() => {
    if (!pinGate) return
    function tryReconnect() {
      if (!hasStoredSession()) return
      // Usuário da sessão guardada, capturado antes da tentativa (o 401 apaga a sessão).
      const sessionUser = currentSessionUserId()
      void authService
        .resolveStoredSession()
        .then(() => {
          if (pinLocked(sessionUser ?? undefined)) resetPinAttempts(sessionUser ?? undefined)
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
            // 401 real: PIN e bloqueio ("Sair") perdem a sessão guardada.
            clearPin(sessionUser ?? undefined)
            clearLock()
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
      // Troca de usuário: o PIN ativo passa a ser o deste usuário (ou nenhum).
      activatePinOwner(pb.authStore.record?.id ?? null)
      // Login válido com sinal: o contador de erros do PIN começa zerado.
      resetPinAttempts()
      clearLock()
      const restored = await restoreSession()
      setContext(restored)
      setPinGate(false)
    } catch (error) {
      throw new Error(friendlyAuthError(error))
    }
  }, [])

  const unlockOfflineSession = useCallback(async () => {
    try {
      // "Sair" com PIN guarda a sessão validada à parte: devolve ela ao
      // authStore antes de restaurar o papel (o PIN destrava, nunca cria).
      restoreLockedSession()
      const restored = await restoreSession()
      clearLock()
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
    if (pinExists() && hasStoredSession()) {
      // "Sair" como bloqueio: preserva PIN, biometria e a última sessão
      // validada deste usuário. Sem sinal, reabrir mostra "Destravar com PIN".
      lockApp()
      setContext(null)
      setUser(null)
      setPinGate(false)
      return
    }
    // Sem PIN (ou sem sessão guardada): sair de verdade, como sempre.
    // O PIN apagado é só o do usuário que está saindo (outros ficam guardados).
    const leavingUser = currentSessionUserId()
    authService.logout()
    clearPin(leavingUser ?? undefined)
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
