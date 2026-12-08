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

export const authService = {
  /** Entra com e-mail/senha e estabelece a sessão (papel + vínculo). */
  async login(email: string, password: string): Promise<{ auth: AuthProfile; role: ProfileRole }> {
    await pb.collection('users').authWithPassword(email, password)
    const auth = await loadAuthProfile()
    const role = effectiveRole(auth)
    return { auth, role }
  },

  /** Renova o token e recarrega o papel (chamado ao abrir o app já logado). */
  async refreshSession(): Promise<{ auth: AuthProfile; role: ProfileRole }> {
    if (!pb.authStore.isValid) throw new Error('Sessão expirada.')
    await pb.collection('users').authRefresh()
    const auth = await loadAuthProfile()
    const role = effectiveRole(auth)
    return { auth, role }
  },

  /** Envia o e-mail de recuperação de senha (requestPasswordReset). */
  async requestPasswordReset(email: string): Promise<void> {
    await pb.collection('users').requestPasswordReset(email)
  },

  /** Encerra a sessão autenticada e limpa o modo demo. */
  logout(): void {
    setDemoProfileOverride(null)
    pb.authStore.clear()
  },
}

/** Traduz erros do PocketBase para mensagens amigáveis em pt-BR. */
export function friendlyAuthError(error: unknown): string {
  const message = error instanceof Error ? error.message : ''
  const status =
    typeof error === 'object' && error !== null && 'status' in error
      ? (error as { status?: number }).status
      : undefined

  if (status === 400 && /failed to authenticate|invalid login|autenticar/i.test(message)) {
    return 'E-mail ou senha incorretos. Verifique e tente novamente.'
  }
  if (status === 400 && /email/i.test(message) && /valid|verif/i.test(message)) {
    return 'Informe um e-mail válido.'
  }
  if (status === 403) {
    return 'Sua conta não tem acesso liberado. Fale com o gestor.'
  }
  if (/failed to fetch|networkerror|load failed/i.test(message)) {
    return 'Sem conexão com o servidor de autenticação. Verifique sua internet.'
  }
  if (/Sessão expirada/i.test(message)) {
    return 'Sua sessão expirou. Entre novamente.'
  }
  if (message) return message
  return 'Não foi possível entrar. Tente novamente.'
}
