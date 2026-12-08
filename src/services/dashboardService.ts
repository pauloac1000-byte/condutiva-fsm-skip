import { alertService, type OperationalAlert } from '@/services/alertService'
import { clientService, type Client } from '@/services/clientService'
import {
  orderService,
  type OrderStatus,
  type Priority,
  type ServiceOrder,
} from '@/services/orderService'
import { proposalService, type Proposal, type ProposalStage } from '@/services/proposalService'
import { scheduleService, type ScheduleItem } from '@/services/scheduleService'
import {
  sessionService,
  type AccessMatrix,
  type ProfileRole,
  type SimulatedUser,
} from '@/services/sessionService'
import { teamService, type Technician } from '@/services/teamService'
import {
  CLOSED_STATUSES as LIFECYCLE_CLOSED,
  ORDER_STATUS_OPTIONS,
} from '@/services/orderLifecycle'

export type DashboardPeriod = 7 | 30 | 90
export type MetricFormat = 'number' | 'currency' | 'percent' | 'days'

export interface KpiMetric {
  id: string
  label: string
  value: number
  format: MetricFormat
  trend?: number
  hint: string
  tone: 'primary' | 'success' | 'warning' | 'danger' | 'info'
}

export interface DashboardOrder {
  id: string
  clientName: string
  type: string
  status: OrderStatus
  priority?: Priority
  technicianId?: string
  technicianName?: string
  openedAt?: string
  scheduledAt?: string
  deadline?: string
  location?: string
  description?: string
  value?: number
  validationPending: boolean
  /** Aceite por e-mail pendente de aprovação do Líder (RISCO MAIOR). */
  emailAcceptancePending?: boolean
}

export interface DashboardScheduleItem {
  id: string
  orderId: string
  technicianId: string
  technicianName: string
  clientName: string
  serviceType: string
  location: string
  date: string
  shift: 'Manhã' | 'Tarde'
  startTime: string
  durationHours: number
}

export interface ActivityItem {
  id: string
  orderId: string
  date: string
  event: string
  author: string
}

export interface ProposalView {
  id: string
  clientName: string
  title: string
  value: number
  stage: ProposalStage
  probability: number
  owner: string
  /** Indica se já existe OS aberta a partir desta proposta. */
  hasOpenedOrder: boolean
}

export interface DashboardData {
  role: ProfileRole
  access: AccessMatrix
  kpis: KpiMetric[]
  orders: DashboardOrder[]
  attentionOrders: DashboardOrder[]
  validationOrders: DashboardOrder[]
  schedule: DashboardScheduleItem[]
  alerts: OperationalAlert[]
  activities: ActivityItem[]
  proposals: ProposalView[]
  leaderContact?: SimulatedUser
  charts: {
    flow: Array<{ label: string; created: number; concluded: number }>
    status: Array<{ label: OrderStatus; value: number }>
    serviceTypes: Array<{ label: string; value: number }>
    revenue: Array<{ label: string; value: number }>
    team: Array<{ label: string; concluded: number; utilization: number }>
    funnel: Array<{ stage: ProposalStage; count: number; value: number }>
    segments: Array<{ label: string; value: number }>
  }
}

const CLOSED_STATUSES: OrderStatus[] = LIFECYCLE_CLOSED
const PRIORITY_WEIGHT: Record<Priority, number> = { Baixa: 1, Média: 2, Alta: 3, Crítica: 4 }

function parseDate(value: string): Date {
  return new Date(`${value.slice(0, 10)}T12:00:00`)
}

function dateKey(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

function addDays(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

function startToday(): Date {
  const today = new Date()
  today.setHours(12, 0, 0, 0)
  return today
}

function isBetween(value: string | undefined, start: Date, end: Date): boolean {
  if (!value) return false
  const date = parseDate(value)
  return date >= start && date <= end
}

function daysBetween(start: string, end: string): number {
  return Math.max(
    0,
    Math.round((parseDate(end).getTime() - parseDate(start).getTime()) / 86_400_000),
  )
}

function variation(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0
  return Math.round(((current - previous) / previous) * 100)
}

function buildPeriodBuckets(orders: ServiceOrder[], period: DashboardPeriod) {
  const end = startToday()
  const start = addDays(end, -(period - 1))
  const bucketCount = period === 7 ? 7 : 6
  const bucketSize = Math.ceil(period / bucketCount)
  return Array.from({ length: bucketCount }, (_, index) => {
    const bucketStart = addDays(start, index * bucketSize)
    const bucketEnd = index === bucketCount - 1 ? end : addDays(bucketStart, bucketSize - 1)
    const shortLabel = bucketStart
      .toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
      .replace('.', '')
    return {
      label: shortLabel,
      created: orders.filter((order) => isBetween(order.openedAt, bucketStart, bucketEnd)).length,
      concluded: orders.filter((order) => isBetween(order.concludedAt, bucketStart, bucketEnd))
        .length,
      revenue: orders
        .filter((order) => isBetween(order.concludedAt, bucketStart, bucketEnd))
        .reduce((sum, order) => sum + order.value, 0),
    }
  })
}

function enrichOrder(
  order: ServiceOrder,
  clients: Client[],
  technicians: Technician[],
  access: AccessMatrix,
  restricted = false,
): DashboardOrder {
  const client = clients.find((item) => item.id === order.clientId)
  const technician = technicians.find((item) => item.id === order.technicianId)
  if (restricted) {
    return {
      id: order.id,
      clientName: client?.name ?? 'Cliente não localizado',
      type: order.type,
      status: order.status,
      scheduledAt: order.scheduledAt,
      validationPending: order.validationPending,
    }
  }
  return {
    id: order.id,
    clientName: client?.name ?? 'Cliente não localizado',
    type: order.type,
    status: order.status,
    priority: order.priority,
    technicianId: order.technicianId,
    technicianName: technician?.name ?? 'Não atribuído',
    openedAt: order.openedAt,
    scheduledAt: order.scheduledAt,
    deadline: order.deadline,
    location: order.location,
    description: access.technicalDetails ? order.description : undefined,
    value: access.financial ? order.value : undefined,
    validationPending: order.validationPending,
    emailAcceptancePending:
      (order.status === 'Em conferência' || order.status === 'Devolvida para correção') &&
      (order.acceptanceHistory ?? []).some(
        (record) => record.method === 'email' && record.emailApproval === 'pendente',
      ),
  }
}

function buildBaseKpis(orders: ServiceOrder[], period: DashboardPeriod): KpiMetric[] {
  const end = startToday()
  const currentStart = addDays(end, -(period - 1))
  const previousEnd = addDays(currentStart, -1)
  const previousStart = addDays(previousEnd, -(period - 1))
  const active = orders.filter((order) => !CLOSED_STATUSES.includes(order.status)).length
  const concluded = orders.filter((order) => isBetween(order.concludedAt, currentStart, end))
  const previousConcluded = orders.filter((order) =>
    isBetween(order.concludedAt, previousStart, previousEnd),
  )
  const createdCurrent = orders.filter((order) =>
    isBetween(order.openedAt, currentStart, end),
  ).length
  const createdPrevious = orders.filter((order) =>
    isBetween(order.openedAt, previousStart, previousEnd),
  ).length
  const onTime = concluded.filter(
    (order) => order.concludedAt && parseDate(order.concludedAt) <= parseDate(order.deadline),
  ).length
  const previousOnTime = previousConcluded.filter(
    (order) => order.concludedAt && parseDate(order.concludedAt) <= parseDate(order.deadline),
  ).length
  const sla = concluded.length ? Math.round((onTime / concluded.length) * 100) : 0
  const previousSla = previousConcluded.length
    ? Math.round((previousOnTime / previousConcluded.length) * 100)
    : 0
  const revenue = concluded.reduce((sum, order) => sum + order.value, 0)
  const previousRevenue = previousConcluded.reduce((sum, order) => sum + order.value, 0)
  const averageTime = concluded.length
    ? concluded.reduce(
        (sum, order) => sum + daysBetween(order.openedAt, order.concludedAt ?? order.deadline),
        0,
      ) / concluded.length
    : 0
  const previousAverage = previousConcluded.length
    ? previousConcluded.reduce(
        (sum, order) => sum + daysBetween(order.openedAt, order.concludedAt ?? order.deadline),
        0,
      ) / previousConcluded.length
    : 0

  return [
    {
      id: 'open',
      label: 'OS Abertas',
      value: active,
      format: 'number',
      trend: variation(createdCurrent, createdPrevious),
      hint: 'volume ativo agora',
      tone: 'primary',
    },
    {
      id: 'concluded',
      label: 'Concluídas no Período',
      value: concluded.length,
      format: 'number',
      trend: variation(concluded.length, previousConcluded.length),
      hint: `últimos ${period} dias`,
      tone: 'success',
    },
    {
      id: 'sla',
      label: 'SLA no Prazo',
      value: sla,
      format: 'percent',
      trend: sla - previousSla,
      hint: 'das ordens concluídas',
      tone: sla >= 85 ? 'success' : 'warning',
    },
    {
      id: 'revenue',
      label: 'Receita Faturada',
      value: revenue,
      format: 'currency',
      trend: variation(revenue, previousRevenue),
      hint: `últimos ${period} dias`,
      tone: 'info',
    },
    {
      id: 'average',
      label: 'Tempo Médio de Atendimento',
      value: Number(averageTime.toFixed(1)),
      format: 'days',
      trend: Number((previousAverage - averageTime).toFixed(1)),
      hint: 'da abertura à conclusão',
      tone: 'warning',
    },
  ]
}

export const dashboardService = {
  async getDashboard(
    profile: ProfileRole,
    period: DashboardPeriod,
    user: SimulatedUser,
  ): Promise<DashboardData> {
    const [orders, clients, technicians, schedule, proposals, funnel, alerts, access] =
      await Promise.all([
        orderService.list(),
        clientService.list(),
        teamService.listAvailable(),
        scheduleService.listToday(),
        proposalService.list(),
        proposalService.getFunnel(),
        alertService.listUnread(),
        sessionService.getAccess(profile),
      ])

    const now = startToday()
    const periodStart = addDays(now, -(period - 1))
    const activeOrders = orders.filter((order) => !CLOSED_STATUSES.includes(order.status))
    const isLate = (order: ServiceOrder) =>
      !CLOSED_STATUSES.includes(order.status) && parseDate(order.deadline) < now
    const sortedQueue = [...activeOrders].sort((a, b) => {
      const lateDifference = Number(isLate(b)) - Number(isLate(a))
      return (
        lateDifference ||
        PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority] ||
        a.deadline.localeCompare(b.deadline)
      )
    })
    const buckets = buildPeriodBuckets(orders, period)
    // Perfis sem acesso financeiro (lider, tecnico, parceiro) não recebem valores.
    if (!access.financial) {
      buckets.forEach((bucket) => {
        bucket.revenue = 0
      })
    }
    const statusLabels: OrderStatus[] = ORDER_STATUS_OPTIONS
    const serviceLabels = [
      'Instalação de Sensores',
      'Comissionamento de Automação',
      'Manutenção de Painel Elétrico',
      'Laudo Técnico',
      'Calibração',
    ]
    const allEnriched = orders.map((order) => enrichOrder(order, clients, technicians, access))
    const scheduleView: DashboardScheduleItem[] = schedule.map((item: ScheduleItem) => {
      const order = orders.find((candidate) => candidate.id === item.orderId)
      const client = clients.find((candidate) => candidate.id === order?.clientId)
      const technician = technicians.find((candidate) => candidate.id === item.technicianId)
      return {
        id: item.id,
        orderId: item.orderId,
        technicianId: item.technicianId,
        technicianName: technician?.name ?? 'Não atribuído',
        clientName: client?.name ?? 'Cliente não localizado',
        serviceType: order?.type ?? 'Serviço não localizado',
        location: order?.location ?? 'Local não informado',
        date: item.date,
        shift: item.shift,
        startTime: item.startTime,
        durationHours: item.durationHours,
      }
    })
    const activities =
      profile === 'comercial' || profile === 'parceiro'
        ? []
        : orders
            .filter((order) => profile !== 'tecnico' || order.technicianId === user.technicianId)
            .flatMap((order) => order.history.map((entry) => ({ ...entry, orderId: order.id })))
            .sort((a, b) => b.date.localeCompare(a.date))
            .slice(0, 8)
    const proposalViews: ProposalView[] = proposals.map((proposal: Proposal) => ({
      id: proposal.id,
      clientName:
        clients.find((client) => client.id === proposal.clientId)?.name ?? 'Cliente não localizado',
      title: proposal.title,
      value: access.financial ? proposal.value : 0,
      stage: proposal.stage,
      probability: proposal.probability,
      owner: proposal.owner,
      hasOpenedOrder: 'hasOpenedOrder' in proposal ? Boolean(proposal.hasOpenedOrder) : false,
    }))

    let kpis: KpiMetric[] = []
    let roleOrders: DashboardOrder[] = []
    let roleSchedule = scheduleView
    let leaderContact: SimulatedUser | undefined

    if (profile === 'gestor') {
      kpis = buildBaseKpis(orders, period)
      roleOrders = allEnriched
    }

    if (profile === 'lider') {
      kpis = [
        {
          id: 'today',
          label: 'Agenda de Hoje',
          value: schedule.length,
          format: 'number',
          hint: 'visitas programadas',
          tone: 'info',
        },
        {
          id: 'running',
          label: 'Em Execução',
          value: orders.filter((order) => order.status === 'Em execução').length,
          format: 'number',
          hint: 'em campo agora',
          tone: 'primary',
        },
        {
          id: 'late',
          label: 'Atrasadas',
          value: orders.filter(isLate).length,
          format: 'number',
          hint: 'exigem intervenção',
          tone: 'danger',
        },
        {
          id: 'parts',
          label: 'Peças Pendentes',
          value: orders.filter((order) => order.status === 'Aguardando peça').length,
          format: 'number',
          hint: 'aguardando material',
          tone: 'warning',
        },
      ]
      roleOrders = sortedQueue.map((order) => enrichOrder(order, clients, technicians, access))
    }

    if (profile === 'comercial') {
      // `orders` já vem filtrado pelo orderService: apenas as OS abertas pelo próprio Comercial.
      roleOrders = allEnriched.filter((order) => !CLOSED_STATUSES.includes(order.status))
      const openProposals = proposals.filter((proposal) => proposal.stage !== 'Fechada')
      const won = proposals.filter((proposal) => proposal.stage === 'Fechada').length
      kpis = [
        {
          id: 'open-proposals',
          label: 'Propostas Abertas',
          value: openProposals.length,
          format: 'number',
          hint: 'oportunidades ativas',
          tone: 'primary',
        },
        {
          id: 'conversion',
          label: 'Taxa de Conversão',
          value: proposals.length ? Math.round((won / proposals.length) * 100) : 0,
          format: 'percent',
          hint: 'sobre o funil atual',
          tone: 'success',
        },
        {
          id: 'negotiation',
          label: 'Valor em Negociação',
          value: openProposals.reduce((sum, proposal) => sum + proposal.value, 0),
          format: 'currency',
          hint: 'potencial em aberto',
          tone: 'info',
        },
        {
          id: 'new-clients',
          label: 'Novos Clientes no Período',
          value: clients.filter((client) => isBetween(client.createdAt, periodStart, now)).length,
          format: 'number',
          hint: `últimos ${period} dias`,
          tone: 'warning',
        },
      ]
    }

    if (profile === 'tecnico') {
      const mine = orders.filter((order) => order.technicianId === user.technicianId)
      const concludedMonth = mine.filter(
        (order) => order.concludedAt?.slice(0, 7) === dateKey(now).slice(0, 7),
      )
      const concludedAll = mine.filter((order) => order.status === 'Concluída' && order.concludedAt)
      const onTime = concludedAll.filter(
        (order) => parseDate(order.concludedAt ?? order.deadline) <= parseDate(order.deadline),
      ).length
      kpis = [
        {
          id: 'my-open',
          label: 'Minhas OS Abertas',
          value: mine.filter((order) => !CLOSED_STATUSES.includes(order.status)).length,
          format: 'number',
          hint: 'na minha fila',
          tone: 'primary',
        },
        {
          id: 'my-concluded',
          label: 'Concluídas no Mês',
          value: concludedMonth.length,
          format: 'number',
          hint: 'entregas realizadas',
          tone: 'success',
        },
        {
          id: 'my-sla',
          label: 'Meu SLA',
          value: concludedAll.length ? Math.round((onTime / concludedAll.length) * 100) : 0,
          format: 'percent',
          hint: 'histórico no prazo',
          tone: 'info',
        },
      ]
      roleOrders = mine
        .filter((order) => order.status !== 'Cancelada')
        .sort((a, b) => PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority])
        .map((order) => enrichOrder(order, clients, technicians, access))
      roleSchedule = scheduleView.filter((item) => item.technicianId === user.technicianId)
    }

    if (profile === 'parceiro') {
      roleOrders = orders
        .filter((order) => order.technicianId === user.technicianId && order.status !== 'Cancelada')
        .map((order) => enrichOrder(order, clients, technicians, access, true))
      roleSchedule = []
      leaderContact = await sessionService.getUser('lider')
    }

    return {
      role: profile,
      access,
      kpis,
      orders: roleOrders,
      attentionOrders: sortedQueue
        .filter(
          (order) =>
            isLate(order) || order.priority === 'Crítica' || order.status === 'Aguardando peça',
        )
        .slice(0, 6)
        .map((order) => enrichOrder(order, clients, technicians, access)),
      validationOrders: orders
        .filter((order) => order.validationPending)
        .map((order) => enrichOrder(order, clients, technicians, access)),
      schedule: roleSchedule,
      alerts: profile === 'gestor' || profile === 'lider' ? alerts : [],
      activities,
      proposals: proposalViews.filter((proposal) => proposal.stage !== 'Fechada'),
      leaderContact,
      charts: {
        flow: buckets.map(({ label, created, concluded }) => ({ label, created, concluded })),
        status: statusLabels.map((label) => ({
          label,
          value: orders.filter((order) => order.status === label).length,
        })),
        serviceTypes: serviceLabels.map((label) => ({
          label,
          value: orders.filter((order) => order.type === label).length,
        })),
        revenue: buckets.map(({ label, revenue }) => ({ label, value: revenue })),
        team: technicians
          .filter((technician) => technician.type === 'Interno')
          .map((technician) => ({
            label: technician.name,
            concluded: orders.filter(
              (order) =>
                order.technicianId === technician.id &&
                isBetween(order.concludedAt, periodStart, now),
            ).length,
            utilization: technician.utilization,
          })),
        funnel,
        segments: Array.from(new Set(clients.map((client) => client.segment))).map((segment) => ({
          label: segment,
          value: clients.filter((client) => client.segment === segment).length,
        })),
      },
    }
  },
}
