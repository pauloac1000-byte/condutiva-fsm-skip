import { exampleData, type ProfileRole, type SimulatedUser } from '@/data/exampleData'
import pb from '@/lib/pocketbase/client'

/**
 * Autenticação real via Skip Cloud (PocketBase) + collection `user_profiles`
 * (usuário → papel do sistema e vínculo com o cadastro de pessoas).
 *
 * A partir de agora o papel do usuário logado vem do banco; o "modo demo"
 * (trocar de papel dentro da sessão, sem novo login) é um override local
 * mantido apenas para facilitar os testes de todos os perfis.
 */

export const DEMO_MODE_STORAGE_KEY = 'condutiva-fsm-demo-profile'

const PROFILE_ROLES: ProfileRole[] = ['gestor', 'lider', 'comercial', 'tecnico', 'parceiro']

/** Papel vindo da collection `user_profiles`, resolvido após o login. */
export interface AuthProfile {
  role: ProfileRole
  personId?: string
}

function isProfileRole(value: string | null | undefined): value is ProfileRole {
  return value !== null && value !== undefined && PROFILE_ROLES.some((role) => role === value)
}

function userNameFallback(record: { name?: string; email?: string }): string {
  if (record.name && record.name.trim()) return record.name
  const local =
    (record.email ?? '')
      .split('@')[0]
      ?.replace(/[._-]+/g, ' ')
      .trim() ?? ''
  return local
    ? local
        .split(' ')
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
    : 'Usuário'
}

function initialsFor(name: string): string {
  const parts = name.trim().split(/\s+/)
  const first = parts[0]?.charAt(0) ?? ''
  const last = parts.length > 1 ? (parts[parts.length - 1]?.charAt(0) ?? '') : ''
  return `${first}${last}`.toUpperCase() || 'U'
}

/** Papel demo em vigor (override local da sessão), se houver. */
export function demoProfileOverride(): ProfileRole | null {
  try {
    const stored = window.localStorage.getItem(DEMO_MODE_STORAGE_KEY)
    return isProfileRole(stored) ? stored : null
  } catch {
    return null
  }
}

export function setDemoProfileOverride(profile: ProfileRole | null): void {
  try {
    if (profile) window.localStorage.setItem(DEMO_MODE_STORAGE_KEY, profile)
    else window.localStorage.removeItem(DEMO_MODE_STORAGE_KEY)
  } catch {
    // Sem armazenamento local: o modo demo só não persiste.
  }
}

/** Busca o papel/vínculo do usuário autenticado na collection `user_profiles`. */
export async function loadAuthProfile(): Promise<AuthProfile> {
  const userId = pb.authStore.record?.id ?? ''
  const record = await pb
    .collection('user_profiles')
    .getFirstListItem<Record<string, unknown>>(`user = "${userId}"`)
  const role = isProfileRole(record.role as string | undefined)
    ? (record.role as ProfileRole)
    : null
  const personId = typeof record.personId === 'string' && record.personId ? record.personId : ''
  return { role: role ?? 'gestor', personId: personId || undefined }
}

/** Papel efetivo da sessão: override demo, quando existe, senão o do banco. */
export function effectiveRole(auth: AuthProfile): ProfileRole {
  return demoProfileOverride() ?? auth.role
}

/** Carrega o usuário de sessão (nome, iniciais, vínculo com o cadastro). */
export function sessionUserFor(auth: AuthProfile, role: ProfileRole): SimulatedUser {
  const record = pb.authStore.record
  const base = exampleData.users[role]
  const name = userNameFallback((record ?? {}) as { name?: string; email?: string })
  return {
    ...base,
    id: record?.id ?? base.id,
    name,
    initials: initialsFor(name),
    email: record?.email ?? base.email,
    // Vínculo com o cadastro de pessoas: banco (personId) tem precedência
    // sobre o mapeamento demo do papel.
    technicianId: auth.personId || base.technicianId,
  }
}

/** Papel guardado no aparelho para abrir o app sem sinal (vinculado ao usuário logado). */
export const OFFLINE_PROFILE_STORAGE_KEY = 'condutiva-fsm-auth-profile'
/** Tempo máximo esperando o servidor antes de tratar a falha como "sem sinal". */
export const NETWORK_TIMEOUT_MS = 15000

interface PersistedAuth extends AuthProfile {
  userId: string
  savedAt: string
}

/** Há token e usuário guardados (mesmo que o token já tenha vencido). */
export function hasStoredSession(): boolean {
  return Boolean(pb.authStore.token && pb.authStore.record)
}

/** O navegador informa que não há conexão. */
export function isDeviceOffline(): boolean {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}

/** Falha de rede (sem resposta do servidor, incluindo timeout). */
export function isNetworkFailure(error: unknown): boolean {
  const status = (error as { status?: number } | null)?.status
  if (status === 0) return true
  if (typeof status === 'number') return false
  const message = error instanceof Error ? error.message : ''
  return /failed to fetch|networkerror|network request failed|load failed/i.test(message)
}

/** O servidor respondeu 401: a sessão expirou de verdade. */
export function isSessionRejected(error: unknown): boolean {
  return (error as { status?: number } | null)?.status === 401
}

/** Limita a espera por uma chamada ao servidor; estouro conta como falha de rede. */
export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(Object.assign(new Error('Tempo esgotado ao falar com o servidor.'), { status: 0 }))
    }, ms)
    promise.then(
      (value) => {
        window.clearTimeout(timer)
        resolve(value)
      },
      (error: unknown) => {
        window.clearTimeout(timer)
        reject(error)
      },
    )
  })
}

/** Guarda o papel do usuário logado no aparelho (para abrir offline). */
export function persistAuthProfile(auth: AuthProfile): void {
  const userId = pb.authStore.record?.id
  if (!userId) return
  const value: PersistedAuth = {
    userId,
    role: auth.role,
    personId: auth.personId,
    savedAt: new Date().toISOString(),
  }
  try {
    window.localStorage.setItem(OFFLINE_PROFILE_STORAGE_KEY, JSON.stringify(value))
  } catch {
    // Sem armazenamento local: o app só abre offline se já houver papel salvo.
  }
}

/** Papel guardado no aparelho, somente se pertence ao usuário da sessão atual. */
export function readPersistedAuthProfile(): AuthProfile | null {
  try {
    const raw = window.localStorage.getItem(OFFLINE_PROFILE_STORAGE_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<PersistedAuth> | null
    if (!value || value.userId !== pb.authStore.record?.id) return null
    const role = value.role
    if (!isProfileRole(role)) return null
    const personId =
      typeof value.personId === 'string' && value.personId ? value.personId : undefined
    return { role, personId }
  } catch {
    return null
  }
}

/** Janela de carência: dias sem validar com o servidor antes de pedir reconexão (sem bloquear). */
export const OFFLINE_GRACE_DAYS = 14

/** Última validação com o servidor é mais antiga que a janela de carência. */
export function reconnectNeeded(): boolean {
  try {
    const raw = window.localStorage.getItem(OFFLINE_PROFILE_STORAGE_KEY)
    if (!raw) return false
    const value = JSON.parse(raw) as Partial<PersistedAuth> | null
    if (!value || value.userId !== pb.authStore.record?.id || !value.savedAt) return false
    const savedAt = Date.parse(value.savedAt)
    if (Number.isNaN(savedAt)) return false
    return Date.now() - savedAt > OFFLINE_GRACE_DAYS * 24 * 60 * 60 * 1000
  } catch {
    return false
  }
}

export function clearPersistedAuthProfile(): void {
  try {
    window.localStorage.removeItem(OFFLINE_PROFILE_STORAGE_KEY)
  } catch {
    // Sem armazenamento local.
  }
}

/** Sessão rejeitada pelo servidor (401): o token realmente expirou ou foi revogado. */
export class SessionRejectedError extends Error {
  constructor() {
    super('Sessão expirada.')
    this.name = 'SessionRejectedError'
  }
}

export const authService = {
  /** Entra com e-mail/senha e estabelece a sessão (papel + vínculo). */
  async login(email: string, password: string): Promise<{ auth: AuthProfile; role: ProfileRole }> {
    // Sem internet a verificação de senha é impossível: falha já com mensagem clara.
    if (isDeviceOffline()) {
      throw Object.assign(new Error('Sem conexão.'), { status: 0 })
    }
    await withTimeout(pb.collection('users').authWithPassword(email, password), NETWORK_TIMEOUT_MS)
    const auth = await withTimeout(loadAuthProfile(), NETWORK_TIMEOUT_MS)
    persistAuthProfile(auth)
    const role = effectiveRole(auth)
    return { auth, role }
  },

  /**
   * Renova o token e recarrega o papel. A sessão só é classificada como
   * "offline" (portão de PIN) quando o aparelho REALMENTE está sem internet
   * (isDeviceOffline) ou uma falha de rede real persiste após 1 repetição.
   * Com internet, falha de renovação NÃO abre o portão de PIN: mantém a sessão
   * guardada e segue o carregamento normal. Só lança SessionRejectedError
   * quando o servidor responde 401.
   */
  async resolveStoredSession(): Promise<{ auth: AuthProfile; offline: boolean }> {
    // Aparelho sem sinal de verdade: abre com o papel guardado (fluxo offline por PIN).
    if (isDeviceOffline()) {
      const persisted = readPersistedAuthProfile()
      if (persisted) return { auth: persisted, offline: true }
      throw Object.assign(new Error('Sem conexão.'), { status: 0 })
    }

    // Com internet: valida a sessão; 401 derruba, o resto não.
    const tryRefresh = async (): Promise<{ auth: AuthProfile; offline: boolean }> => {
      await withTimeout(pb.collection('users').authRefresh(), NETWORK_TIMEOUT_MS)
      const auth = await withTimeout(loadAuthProfile(), NETWORK_TIMEOUT_MS)
      persistAuthProfile(auth)
      return { auth, offline: false }
    }
    // Erro do servidor (não-rede, ex. 5xx) com internet: mantém a sessão
    // guardada e segue o carregamento normal — nunca portão de PIN.
    const onlineFallback = (error: unknown): { auth: AuthProfile; offline: boolean } => {
      if (isSessionRejected(error)) {
        clearPersistedAuthProfile()
        pb.authStore.clear()
        throw new SessionRejectedError()
      }
      const persisted = readPersistedAuthProfile()
      if (persisted) return { auth: persisted, offline: false }
      throw error
    }

    try {
      return await tryRefresh()
    } catch (error) {
      if (!isNetworkFailure(error)) return onlineFallback(error)
      if (isSessionRejected(error)) {
        clearPersistedAuthProfile()
        pb.authStore.clear()
        throw new SessionRejectedError()
      }
    }

    // Falha de rede na 1ª tentativa: repete uma vez antes de classificar como offline.
    try {
      return await tryRefresh()
    } catch (error) {
      if (!isNetworkFailure(error)) return onlineFallback(error)
      if (isSessionRejected(error)) {
        clearPersistedAuthProfile()
        pb.authStore.clear()
        throw new SessionRejectedError()
      }
      // Falha de rede real persistente (2 tentativas): trata como offline.
      const persisted = readPersistedAuthProfile()
      if (persisted) return { auth: persisted, offline: true }
      throw Object.assign(new Error('Sem conexão.'), { status: 0 })
    }
  },

  /** Envia o e-mail de recuperação de senha (requestPasswordReset). */
  async requestPasswordReset(email: string): Promise<void> {
    await pb.collection('users').requestPasswordReset(email)
  },

  /** Encerra a sessão autenticada e limpa o modo demo. */
  logout(): void {
    setDemoProfileOverride(null)
    clearPersistedAuthProfile()
    pb.authStore.clear()
  },
}

/**
 * Traduz erros do PocketBase para mensagens amigáveis em pt-BR.
 * Nunca devolve o texto cru do servidor: qualquer caso não reconhecido
 * cai em uma mensagem genérica em português.
 */
export function friendlyAuthError(error: unknown): string {
  const message = error instanceof Error ? error.message : ''
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? (error as { status?: number }).status
      : undefined

  // Rede indisponível (status 0 = fetch falhou antes de responder).
  if (
    status === 0 ||
    /failed to fetch|networkerror|network request failed|load failed|timeout/i.test(message)
  ) {
    return 'Sem conexão com a internet. Conecte-se para entrar pela primeira vez — depois o app funciona offline.'
  }
  if (status === 400 && /failed to authenticate|invalid login|autenticar/i.test(message)) {
    return 'E-mail ou senha incorretos. Verifique e tente novamente.'
  }
  if (status === 400 && /email/i.test(message) && /valid|verif/i.test(message)) {
    return 'Informe um e-mail válido.'
  }
  if (status === 401) {
    return 'E-mail ou senha incorretos. Verifique e tente novamente.'
  }
  if (status === 403) {
    return 'Sua conta não tem acesso liberado. Fale com o gestor.'
  }
  if (status === 404) {
    return 'Serviço de autenticação indisponível no momento. Tente novamente em instantes.'
  }
  if (typeof status === 'number' && status >= 500) {
    return 'O servidor de autenticação está com problemas no momento. Tente novamente em instantes.'
  }
  if (/Sessão expirada/i.test(message)) {
    return 'Sua sessão expirou. Entre novamente.'
  }
  // Texto cru do servidor em inglês (ex.: "Something went wrong.") —
  // nunca mostrar assim para o usuário.
  if (
    /something went wrong|unexpected error|internal server error|file not found|an error occurred/i.test(
      message,
    )
  ) {
    return 'Algo deu errado ao falar com o servidor. Tente novamente em instantes.'
  }
  // Qualquer outro caso (incluindo texto cru em inglês que não casou com as
  // regras acima) vira uma mensagem genérica em português — nunca o texto cru.
  return 'Não foi possível entrar. Tente novamente em instantes se persistir.'
}
