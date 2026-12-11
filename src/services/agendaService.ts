import { exampleData, type ServiceOrder } from '@/data/exampleData'
import { hydrateOrderClientData } from '@/services/orderClientHydrator'
import {
  PermissionDeniedError,
  canViewOrder,
  currentAccessContext,
  type AccessContext,
} from '@/services/accessControl'
import { simulateLatency, todayKey } from '@/services/serviceUtils'

/**
 * Persistência local do quadro de agenda (sem banco): grava as marcações
 * {OS → técnico, data} no localStorage e as reaplica sobre os dados de
 * exemplo ao carregar, como nas demais telas com persistência local.
 */
const STORAGE_KEY = 'condutiva-fsm-agenda-board'

interface StoredAssignment {
  orderId: string
  technicianId: string
  date: string
}

let restored = false

function restorePersisted(): void {
  if (restored) return
  restored = true
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as StoredAssignment[]
    for (const entry of parsed) {
      const order = exampleData.orders.find((item) => item.id === entry.orderId)
      if (order) {
        order.technicianId = entry.technicianId
        order.scheduledAt = entry.date
      }
    }
  } catch {
    // Sem persistência local disponível: a agenda segue só em memória.
  }
}

function persist(): void {
  try {
    const assignments: StoredAssignment[] = exampleData.orders
      .filter((order) => order.scheduledAt)
      .map((order) => ({
        orderId: order.id,
        technicianId: order.technicianId ?? '',
        date: order.scheduledAt as string,
      }))
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(assignments))
  } catch {
    // Sem persistência local disponível.
  }
}

function appendHistory(order: ServiceOrder, event: string, author: string): void {
  order.history.push({
    id: `${order.id}-H${Date.now()}`,
    date: new Date().toISOString(),
    event,
    author,
  })
}

/**
 * Registra um evento no histórico de uma OS pelo id (usado pelo módulo de
 * viagem regional, que só tem os ids das OS incluídas). Reaplica as marcações
 * persistidas antes de localizar a OS.
 */
export function appendTripHistory(orderId: string, event: string, author: string): void {
  restorePersisted()
  const order = exampleData.orders.find((item) => item.id === orderId)
  if (!order) return
  appendHistory(order, event, author)
}

/** Apenas o Líder Técnico e o Gestor distribuem a agenda; demais perfis leem. */
export function canEditAgenda(context: AccessContext = currentAccessContext()): boolean {
  return context.profile === 'lider' || context.profile === 'gestor'
}

/**
 * Duração padrão de cada bloco do quadro, em dias: 1 dia de serviço por
 * bloco (documentado na interface).
 */
export const AGENDA_BLOCK_DAYS = 1

/** Dias da semana exibidos nas colunas do quadro, de segunda a sábado. */
export const WEEK_DAYS = ['Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'] as const

/** OS pronta para o quadro (recortes usados na interface). */
export interface BoardOrder {
  id: string
  priority: import('@/data/exampleData').Priority
  status: import('@/data/exampleData').OrderStatus
  clientName?: string
  plantName?: string
  technicianId?: string
  scheduledAt?: string
  deadline: string
  openedAt: string
}

/** Técnico/parceiro ativo, uma linha do quadro. */
export interface BoardTechnician {
  id: string
  name: string
  type: 'Interno' | 'Parceiro'
}

/** Chave de célula do quadro: técnico × dia. */
export function agendaBoardKey(technicianId: string, date: string): string {
  return `${technicianId}::${date}`
}

/** Chave da OS já agendada (técnico + data gravados na OS). */
export function agendaBoardKeyForOrder(order: BoardOrder): string {
  return agendaBoardKey(order.technicianId ?? '', order.scheduledAt ?? '')
}

function dateKeyFrom(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Soma (ou subtrai) dias a uma data AAAA-MM-DD, devolvendo AAAA-MM-DD. */
export function addDaysKey(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T12:00:00`)
  date.setDate(date.getDate() + days)
  return dateKeyFrom(date)
}

/** Domingo anterior à data (semana começa na segunda-feira). */
export function weekStartKey(from: Date): string {
  const date = new Date(from.getFullYear(), from.getMonth(), from.getDate())
  const offset = (date.getDay() + 6) % 7 // seg=0 … dom=6
  date.setDate(date.getDate() - offset)
  return dateKeyFrom(date)
}

/** Rótulo curto da célula: "12/mai" ou "hoje". */
export function dayLabel(dateKey: string): string {
  if (dateKey === todayKey()) return 'hoje'
  const [, month, day] = dateKey.split('-')
  const months = [
    'jan',
    'fev',
    'mar',
    'abr',
    'mai',
    'jun',
    'jul',
    'ago',
    'set',
    'out',
    'nov',
    'dez',
  ]
  return `${Number(day)}/${months[Number(month) - 1] ?? month}`
}

/** Status que ainda aparecem no quadro (não fechadas). */
const BOARD_OPEN_STATUSES = [
  'Aberta',
  'Em triagem',
  'Orçamentada',
  'Aguardando aprovação',
  'Aprovada',
  'Agendada',
  'Em execução',
  'Devolvida para correção',
  'Em conferência',
] as const

export const agendaService = {
  /**
   * Dados do quadro: técnicos ativos (linhas) e as OS abertas visíveis ao
   * perfil (blocos e fila). Pendente = sem `scheduledAt`; agendada = com
   * `scheduledAt` (data AAAA-MM-DD gravada na OS).
   */
  async board(): Promise<{ orders: BoardOrder[]; technicians: BoardTechnician[] }> {
    await simulateLatency()
    restorePersisted()
    // Nomes de cliente/planta resolvidos pelos vínculos reais do banco
    // (idem lista de OS e detalhe) — o board não mostra "Cliente não informado"
    // quando o vínculo existe.
    await hydrateOrderClientData()
    const context = currentAccessContext()
    const technicians: BoardTechnician[] = exampleData.team
      .filter((member) => member.active)
      .map((member) => ({ id: member.id, name: member.name, type: member.type }))
    const orders: BoardOrder[] = exampleData.orders
      .filter((order) => canViewOrder(context, order))
      .filter((order) => (BOARD_OPEN_STATUSES as readonly string[]).includes(order.status))
      .map((order) => ({
        id: order.id,
        priority: order.priority,
        status: order.status,
        clientName: order.clientName,
        plantName: order.plantName,
        technicianId: order.technicianId,
        scheduledAt: order.scheduledAt,
        deadline: order.deadline,
        openedAt: order.openedAt,
      }))
      .sort((a, b) => {
        if (a.scheduledAt && b.scheduledAt && a.scheduledAt !== b.scheduledAt) {
          return a.scheduledAt.localeCompare(b.scheduledAt)
        }
        if (a.deadline !== b.deadline) return a.deadline.localeCompare(b.deadline)
        return a.id.localeCompare(b.id)
      })
    return { orders, technicians }
  },

  /**
   * Agenda uma OS com um técnico em uma data (AAAA-MM-DD). Não altera o
   * status da OS — agendar é apenas distribuição da equipe. Se a OS já
   * estava agendada, a marcação é substituída (reagendamento).
   */
  async schedule(
    orderId: string,
    technicianId: string,
    technicianName: string,
    date: string,
  ): Promise<void> {
    await simulateLatency()
    restorePersisted()
    const context = currentAccessContext()
    if (!canEditAgenda(context)) {
      throw new PermissionDeniedError(
        'Apenas o Líder Técnico ou o Gestor distribui a agenda da equipe.',
      )
    }
    const order = exampleData.orders.find((item) => item.id === orderId)
    if (!order) throw new Error('Ordem de serviço não encontrada.')
    if (!canViewOrder(context, order)) {
      throw new PermissionDeniedError(
        'Esta ordem de serviço não está disponível para o seu perfil.',
      )
    }
    if (!techniciansExist(technicianId)) {
      throw new PermissionDeniedError('Técnico não encontrado na equipe ativa.')
    }
    const wasScheduled = Boolean(order.scheduledAt)
    const previousTechnicianId = order.technicianId
    order.technicianId = technicianId
    order.scheduledAt = date
    if (wasScheduled && previousTechnicianId !== technicianId) {
      appendHistory(order, `foi reagendada para ${date} com ${technicianName}`, context.userName)
    } else if (wasScheduled) {
      appendHistory(order, `foi reagendada para ${date}`, context.userName)
    } else {
      appendHistory(order, `foi agendada para ${date} com ${technicianName}`, context.userName)
    }
    persist()
  },

  /**
   * Desagenda uma OS: volta para a fila lateral do quadro. Mantém o técnico
   * atribuído (a atribuição é do fluxo de OS); remove apenas o agendamento.
   */
  async unschedule(orderId: string): Promise<void> {
    await simulateLatency()
    restorePersisted()
    const context = currentAccessContext()
    if (!canEditAgenda(context)) {
      throw new PermissionDeniedError(
        'Apenas o Líder Técnico ou o Gestor distribui a agenda da equipe.',
      )
    }
    const order = exampleData.orders.find((item) => item.id === orderId)
    if (!order) throw new Error('Ordem de serviço não encontrada.')
    if (!canViewOrder(context, order)) {
      throw new PermissionDeniedError(
        'Esta ordem de serviço não está disponível para o seu perfil.',
      )
    }
    if (!order.scheduledAt) return
    order.scheduledAt = undefined
    appendHistory(order, 'teve o agendamento removido da agenda da equipe', context.userName)
    persist()
  },
}

function techniciansExist(technicianId: string): boolean {
  return exampleData.team.some((member) => member.active && member.id === technicianId)
}
