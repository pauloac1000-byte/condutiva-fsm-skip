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
  isSessionRejected,
} from '@/services/authService'
import { restoreSession, sessionResolution, type AccessContext } from '@/services/accessControl'
import {
  activatePinOwner,
  clearLegacyLockedSession,
  clearPin,
  currentSessionUserId,
  pinLocked,
  pinOfflineBlockReason,
  pinUsableOffline,
  renewPinValidity,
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
  /**
   * Sem internet, com sessão guardada, mas sem PIN criado: o login não
   * funcionaria offline — o app mostra "Conecte-se à internet para entrar".
   */
  offlineWithoutPin: boolean
  /**
   * Motivo pelo qual o PIN existente não destrava offline: 'expirado' (>7 dias
   * sem conexão) ou 'bloqueado' (5 erros). Aparece na tela offline-sem-PIN.
   */
  offlinePinBlockReason: 'expirado' | 'bloqueado' | null
  /** Sessão derrubada por 401: a tela de login mostra "Sua sessão expirou". */
  sessionExpired: boolean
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
  const [offlineWithoutPin, setOfflineWithoutPin] = useState(false)
  const [offlinePinBlockReason, setOfflinePinBlockReason] = useState<
    'expirado' | 'bloqueado' | null
  >(null)
  const [sessionExpired, setSessionExpired] = useState(false)

  const loadContext = useCallback(async () => {
    // Limpeza idempotente da chave antiga do "Sair" (lockSession removido):
    // quem tinha o app travado abre e cai no login normal, sem trava.
    clearLegacyLockedSession()
    // Sinal único de "sessão expirada": havia sessão guardada antes de validar
    // e o restore terminou SEM sessão — só acontece quando o servidor respondeu
    // 401 (restoreSession nunca devolve sessão nula por outro motivo).
    const hadStoredSession = hasStoredSession()
    try {
      const restored = await restoreSession()
      setContext(restored)
      setOfflineWithoutPin(false)
      setOfflinePinBlockReason(null)
      setSessionExpired(hadStoredSession && !restored.authenticated)
      // Portão de PIN só com o aparelho REALMENTE sem internet: quando a sessão
      // só pôde ser aberta com dados guardados por falta de sinal E o PIN ainda
      // é utilizável (dentro dos 7 dias, sem bloqueio), exigimos o PIN.
      // PIN expirado ou bloqueado cai no caso "sem PIN": mensagem + motivo.
      // Com internet NUNCA há portão de PIN.
      setPinGate(isDeviceOffline() && sessionResolution() === 'offline' && pinUsableOffline())
    } catch {
      if (isDeviceOffline() && hasStoredSession()) {
        setContext(null)
        setSessionExpired(false)
        if (pinUsableOffline()) {
          // Sem sinal, sessão guardada + PIN utilizável: destravar com PIN.
          setPinGate(true)
          setOfflineWithoutPin(false)
          setOfflinePinBlockReason(null)
        } else {
          // Sem sinal, sessão guardada, SEM PIN (ou PIN expirado/bloqueado):
          // o login não funcionaria offline — mensagem + motivo curto.
          setOfflineWithoutPin(true)
          setOfflinePinBlockReason(pinOfflineBlockReason())
          setPinGate(false)
        }
      } else {
        // Sem sessão válida: segue como não autenticado (tela de login).
        setContext(null)
        setPinGate(false)
        setOfflineWithoutPin(false)
        setOfflinePinBlockReason(null)
        setSessionExpired(false)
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
        setOfflineWithoutPin(false)
        setOfflinePinBlockReason(null)
      }
    })
  }, [loadContext])

  // Ao voltar o sinal com o portão ativo: 401 real derruba a sessão (volta ao
  // login com "Sua sessão expirou"); reconexão bem-sucedida renova a sessão
  // sozinha e o PIN segue válido.
  useEffect(() => {
    if (!pinGate) return
    function tryReconnect() {
      if (!hasStoredSession()) return
      // Usuário da sessão guardada, capturado antes da tentativa (o 401 apaga a sessão).
      const sessionUser = currentSessionUserId()
      void authService
        .resolveStoredSession()
        .then(() => {
          // Reconexão bem-sucedida com internet: contador zerado + prazo de 7 dias renovado.
          if (pinLocked(sessionUser ?? undefined)) resetPinAttempts(sessionUser ?? undefined)
          renewPinValidity(sessionUser ?? undefined)
          return restoreSession()
        })
        .then((restored) => {
          if (restored) {
            setContext(restored)
            setPinGate(false)
            setSessionExpired(false)
          }
        })
        .catch((error) => {
          if (isSessionRejected(error)) {
            // 401 real: a sessão guardada e o PIN perdem a validade — volta ao
            // login com a mensagem de sessão expirada.
            clearPin(sessionUser ?? undefined)
            setPinGate(false)
            setSessionExpired(true)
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
      const loggedInUser = pb.authStore.record?.id ?? null
      activatePinOwner(loggedInUser)
      // Login válido com sinal: o contador de erros do PIN começa zerado e o
      // prazo offline de 7 dias é renovado (se o usuário já tiver PIN).
      resetPinAttempts(loggedInUser ?? undefined)
      renewPinValidity(loggedInUser ?? undefined)
      const restored = await restoreSession()
      setContext(restored)
      setPinGate(false)
      setOfflineWithoutPin(false)
      setOfflinePinBlockReason(null)
      setSessionExpired(false)
    } catch (error) {
      throw new Error(friendlyAuthError(error))
    }
  }, [])

  const unlockOfflineSession = useCallback(async () => {
    try {
      // O PIN destrava a sessão offline já validada — nunca cria sessão nova.
      const restored = await restoreSession()
      setContext(restored)
      setPinGate(false)
      setSessionExpired(false)
    } catch (error) {
      if (isSessionRejected(error)) {
        // 401 real durante o destravar: sessão e PIN perdem a validade.
        clearPin(currentSessionUserId() ?? undefined)
        setPinGate(false)
        setSessionExpired(true)
        throw error
      }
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
    // Regra única: "Sair" sai de verdade SEMPRE — apaga sessão, PIN guardado e
    // papel demo. Não existe mais bloqueio/trava no lugar do logout.
    const leavingUser = currentSessionUserId()
    authService.logout()
    clearPin(leavingUser ?? undefined)
    setContext(null)
    setUser(null)
    setPinGate(false)
    setOfflineWithoutPin(false)
    setOfflinePinBlockReason(null)
    setSessionExpired(false)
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
      offlineWithoutPin,
      offlinePinBlockReason,
      sessionExpired,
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
    offlineWithoutPin,
    offlinePinBlockReason,
    sessionExpired,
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
