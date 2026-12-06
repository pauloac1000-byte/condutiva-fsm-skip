import {
  exampleData,
  type AccessMatrix,
  type ProfileRole,
  type SimulatedUser,
} from '@/data/exampleData'
import { cloneValue } from '@/services/serviceUtils'

/**
 * Controle de acesso por perfil na camada de serviços.
 * Todas as consultas e mutações passam por aqui: o serviço devolve/aceita
 * somente o que o perfil simulado atual pode ver ou fazer.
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
  userId: string
}

function userFor(profile: ProfileRole): SimulatedUser {
  return exampleData.users[profile]
}

/** Perfil atual da sessão simulada (mesma chave usada pelo sessionService). */
export function currentProfile(): ProfileRole {
  try {
    const stored = window.localStorage.getItem('condutiva-fsm-profile')
    if (
      stored === 'gestor' ||
      stored === 'lider' ||
      stored === 'comercial' ||
      stored === 'tecnico' ||
      stored === 'parceiro'
    ) {
      return stored
    }
  } catch {
    // Sem armazenamento local: assume o perfil padrão.
  }
  return 'gestor'
}

/** Monta o contexto de acesso a partir do perfil atual (simulado). */
export function currentAccessContext(): AccessContext {
  const profile = currentProfile()
  const user = userFor(profile)
  return {
    profile,
    access: cloneValue(exampleData.access[profile]),
    technicianId: user.technicianId,
    userName: user.name,
    userId: user.id,
  }
}

/** Contexto a partir de um perfil explícito (usado pelo dashboardService). */
export function accessContextFor(profile: ProfileRole): AccessContext {
  const user = userFor(profile)
  return {
    profile,
    access: cloneValue(exampleData.access[profile]),
    technicianId: user.technicianId,
    userName: user.name,
    userId: user.id,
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

/** O perfil pode executar a mutação na ordem? Recusa com erro quando não pode. */
export function requireOrderMutation(
  context: AccessContext,
  order: { id: string; technicianId?: string; history?: Array<{ event: string; author: string }> },
  action: string,
): void {
  switch (context.profile) {
    case 'gestor':
      return
    case 'lider':
      // Líder Técnico atribui, reagenda e acompanha as OS da equipe e parceiros.
      return
    case 'comercial':
      if (!isOrderOpenedByCommercial(order, context.userName)) {
        throw new PermissionDeniedError(`Seu perfil só pode ${action} ordens abertas por você.`)
      }
      return
    case 'tecnico':
    case 'parceiro':
      if (order.technicianId !== context.technicianId) {
        throw new PermissionDeniedError(`Seu perfil só pode ${action} ordens atribuídas a você.`)
      }
      return
    default:
      throw new PermissionDeniedError('Perfil sem permissão para esta ação.')
  }
}

/** Valida uma permissão da matriz de acesso (ex.: canChangePriority). */
export function requirePermission(
  context: AccessContext,
  check: keyof AccessMatrix,
  action: string,
): void {
  if (!context.access[check]) {
    throw new PermissionDeniedError(`Seu perfil não tem permissão para ${action}.`)
  }
}

/**
 * Remove os campos financeiros quando o perfil não tem acesso: valor da
 * OS/proposta, horas previstas, deslocamento previsto e o valor dos itens
 * adicionais. O escopo contratado continua visível para quem executa.
 */
export function stripFinancial<
  T extends {
    value?: number
    plannedHours?: number
    plannedTravelHours?: number
    additionalItems?: Array<{ value?: number }>
  },
>(order: T, context: AccessContext): T {
  if (context.access.financial) return order
  const stripped = {
    ...order,
    value: undefined,
    plannedHours: undefined,
    plannedTravelHours: undefined,
  }
  if (stripped.additionalItems) {
    stripped.additionalItems = stripped.additionalItems.map((item) => ({
      ...item,
      value: undefined,
    }))
  }
  return stripped as T
}

/**
 * O Comercial acompanha apenas as ordens criadas a partir das propostas dele.
 * Na base simulada, a abertura é registrada no histórico da ordem
 * ("foi aberta", autor = nome do comercial).
 */
function isOrderOpenedByCommercial(
  order: { history?: Array<{ event: string; author: string }> },
  userName: string,
): boolean {
  if (!order.history) return false
  const firstNames = userName
    .split(' ')
    .map((part) => part.split(' ')[0])
    .filter(Boolean)
  return order.history.some(
    (entry) => entry.event.startsWith('foi aberta') && matchesAuthor(entry.author, firstNames),
  )
}

function matchesAuthor(author: string, names: string[]): boolean {
  const normalized = author
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
  return names.some((name) => {
    const candidate = name
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
    return normalized.startsWith(candidate) || normalized.includes(candidate)
  })
}
