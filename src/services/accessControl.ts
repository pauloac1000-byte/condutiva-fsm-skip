import { exampleData } from '@/data/demoData'
import type { AccessMatrix, ProfileRole, SimulatedUser } from '@/services/domainTypes'
import pb from '@/lib/pocketbase/client'
import {
  DEMO_MODE_STORAGE_KEY,
  SessionRejectedError,
  authService,
  demoProfileOverride,
  hasStoredSession,
  type AuthProfile,
} from '@/services/authService'
import { cloneValue } from '@/services/serviceUtils'

/**
 * Controle de acesso por perfil na camada de serviços.
 * Todas as consultas e mutações passam por aqui: o serviço devolve/aceita
 * somente o que o perfil da SESSÃO AUTENTICADA pode ver ou fazer.
 *
 * O papel real vem da collection `user_profiles` (usuário autenticado → papel
 * e vínculo com o cadastro de pessoas). O override de demo troca o papel sem
 * novo login, apenas para facilitar os testes dos demais perfis.
 */

export class PermissionDeniedError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PermissionDeniedError'
  }
}

export interface AccessContext {
  profile: ProfileRole
  access: AccessMatrix
  technicianId?: string
  userName: string
  userEmail?: string
  userId: string
  /** Papel real do login (sem override demo). */
  authRole: ProfileRole
  authenticated: boolean
  /** Limpa a sessão autenticada (usado pelo botão Sair). */
  logout?: () => void
}

const PROFILE_STORAGE_KEY = DEMO_MODE_STORAGE_KEY

function cachedAuth(): AuthProfile | null {
  const value = (globalThis as { __condutivaAuthProfile?: AuthProfile | null })
    .__condutivaAuthProfile
  return value ?? null
}

function storeAuth(auth: AuthProfile | null): void {
  ;(globalThis as { __condutivaAuthProfile?: AuthProfile | null }).__condutivaAuthProfile = auth
}

function accessFor(profile: ProfileRole): AccessMatrix {
  return cloneValue(exampleData.access[profile])
}

function userFor(profile: ProfileRole, auth: AuthProfile): SimulatedUser {
  const base = exampleData.users[profile]
  const record = pb.authStore.record
  const name = (record?.name as string | undefined)?.trim() || base.name
  const initials =
    name
      .trim()
      .split(/\s+/)
      .map((part) => part.charAt(0))
      .slice(0, 2)
      .join('')
      .toUpperCase() || base.initials
  return {
    ...base,
    id: record?.id ?? base.id,
    name,
    initials,
    email: (record?.email as string | undefined) ?? base.email,
    // Vínculo com o cadastro de pessoas: banco (personId) tem precedência
    // sobre o mapeamento demo do papel.
    technicianId: auth.personId || base.technicianId,
  }
}

function contextFor(profile: ProfileRole, auth: AuthProfile | null): AccessContext {
  const resolvedAuth = auth ?? {
    role: profile,
    personId: exampleData.users[profile].technicianId,
  }
  const user = userFor(profile, resolvedAuth)
  return {
    profile,
    access: accessFor(profile),
    technicianId: user.technicianId,
    userName: user.name,
    userEmail: user.email,
    userId: user.id,
    authRole: resolvedAuth.role,
    // Sessão guardada no aparelho vale mesmo sem sinal (o token vencido é validado ao voltar a rede).
    authenticated: hasStoredSession(),
    logout: () => pb.authStore.clear(),
  }
}

/**
 * Papel efetivo da sessão autenticada: override demo quando existe e o login
 * está válido, senão o papel do banco. Enquanto a sessão carrega (auth ainda
 * não resolvido) usa o papel persistido, para as telas não piscarem.
 */
export function currentProfile(): ProfileRole {
  const override = demoProfileOverride()
  if (override && hasStoredSession()) return override
  return cachedAuth()?.role ?? 'gestor'
}

/** Contexto de acesso do usuário autenticado (papel + vínculo do banco). */
export function currentAccessContext(): AccessContext {
  const profile = currentProfile()
  return contextFor(profile, cachedAuth())
}

/** Contexto a partir de um papel explícito (usado pelo dashboardService). */
export function accessContextFor(profile: ProfileRole): AccessContext {
  return contextFor(profile, cachedAuth())
}

/**
 * Como a última resolução de sessão terminou: validada pelo servidor ('online'),
 * aberta com os dados guardados no aparelho ('offline') ou sem sessão ('none').
 * Usado pelo portão de PIN: só exige PIN quando a sessão NÃO foi validada agora.
 */
export type SessionResolution = 'online' | 'offline' | 'none'
let lastSessionResolution: SessionResolution = 'none'
export function sessionResolution(): SessionResolution {
  return lastSessionResolution
}

/** Carrega a sessão ao abrir o app já logado (token válido → papel do banco). */
export async function restoreSession(): Promise<AccessContext> {
  if (!hasStoredSession()) {
    storeAuth(null)
    clearDemoOverride()
    lastSessionResolution = 'none'
    return currentAccessContext()
  }
  // Sem sinal usa o papel guardado no aparelho; só 401 do servidor derruba a sessão.
  let auth: AuthProfile
  try {
    const resolved = await authService.resolveStoredSession()
    auth = resolved.auth
    lastSessionResolution = resolved.offline ? 'offline' : 'online'
  } catch (error) {
    if (error instanceof SessionRejectedError) {
      storeAuth(null)
      clearDemoOverride()
      lastSessionResolution = 'none'
      return currentAccessContext()
    }
    // Sem papel guardado e sem sinal: a sessão não pode ser aberta agora.
    throw error
  }
  storeAuth(auth)
  // Override demo inválido: papel de demo que não combina com nada real.
  if (demoProfileOverride() && demoProfileOverride() === auth.role) {
    try {
      window.localStorage.removeItem(PROFILE_STORAGE_KEY)
    } catch {
      // Sem armazenamento local.
    }
  }
  return currentAccessContext()
}

/** Limpa o papel de demo (volta ao papel real do login). */
export function clearDemoOverride(): void {
  try {
    window.localStorage.removeItem(PROFILE_STORAGE_KEY)
  } catch {
    // Sem armazenamento local.
  }
}

/** Aplica o papel de demo na sessão atual (só enquanto logado). */
export function applyDemoOverride(profile: ProfileRole): void {
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, profile)
  } catch {
    // Sem armazenamento local.
  }
}

/**
 * O perfil pode ver a ordem em uma consulta?
 * - gestor: todas
 * - lider: as próprias + de toda a equipe técnica e parceiros externos
 * - comercial: apenas as ordens abertas/registradas por ele
 * - tecnico e parceiro: apenas as atribuídas a ele
 */
export function canViewOrder(
  context: AccessContext,
  order: { technicianId?: string; history?: Array<{ event: string; author: string }> },
): boolean {
  switch (context.profile) {
    case 'gestor':
    case 'lider':
      return true
    case 'comercial':
      return isOrderOpenedByCommercial(order, context.userName)
    case 'tecnico':
    case 'parceiro':
      return order.technicianId === context.technicianId
    default:
      return false
  }
}

function isOrderOpenedByCommercial(
  order: { history?: Array<{ event: string; author: string }> },
  userName: string,
): boolean {
  return Boolean(
    order.history?.some((entry) => entry.event === 'created' && entry.author === userName),
  )
}

/** Exige uma permissão do papel atual; lança quando não tem. */
export function requirePermission(
  context: AccessContext,
  permission: keyof AccessMatrix,
  message: string,
): void {
  if (!context.access[permission]) throw new PermissionDeniedError(message)
}

/** Exige permissão para mutar uma ordem visível ao perfil. */
export function requireOrderMutation(
  context: AccessContext,
  order: { technicianId?: string; history?: Array<{ event: string; author: string }> },
  message: string,
): void {
  if (!canViewOrder(context, order)) throw new PermissionDeniedError(message)
}

/**
 * Oculta campos financeiros para perfis sem permissão.
 * Assinatura (value, context, keys?) — keys ausente esconde o campo `value`,
 * que é o campo financeiro padrão em todas as entidades do domínio.
 */
export function stripFinancial<T extends object>(
  value: T,
  context: AccessContext,
  keys?: Array<keyof T>,
): T {
  if (context.access.financial) return value
  const copy = cloneValue(value) as T & Record<string, unknown>
  for (const key of keys ?? (['value'] as Array<keyof T>)) delete copy[key as string]
  return copy
}
