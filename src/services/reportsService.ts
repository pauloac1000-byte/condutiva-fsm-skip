/**
 * Relatórios — uma fonte de dados por relatório, montada a partir dos serviços
 * existentes (orderService, clientService, teamService, managerIndicators).
 * Nada busca coleção do PocketBase direto na tela.
 */
import { clientService } from '@/services/clientService'
import { orderService, CLOSED_STATUSES, type ServiceOrder } from '@/services/orderService'
import { slaForOrder } from '@/services/orderLifecycle'
import { teamService } from '@/services/teamService'
import { loadManagerIndicators } from '@/services/managerIndicators'

export type ReportPeriod = 7 | 30 | 90

export interface ReportFilters {
  period: ReportPeriod
  clientId: string // 'todos' = sem filtro
  technicianId: string // 'todos' = sem filtro
}

export interface ReportOption {
  id: string
  label: string
}

export interface OperationRow {
  os: string
  cliente: string
  tipo: string
  status: string
  prioridade: string
  tecnico: string
  abertura: string
  prazo: string
  sla: string
}

export interface TeamRow {
  tecnico: string
  concluidas: number
  noPrazo: number
  slaPct: number
  primeiraVisita: number
  primeiraVisitaPct: number
  reincidentes: number
}

export interface RevenueRow {
  os: string
  cliente: string
  tipo: string
  tecnico: string
  status: string
  conclusao: string
  valor: string
}

export interface ReportsData {
  operationRows: OperationRow[]
  teamRows: TeamRow[]
  revenueRows: RevenueRow[]
  /** Toda a base, para popular os filtros (cliente/técnico). */
  clientOptions: ReportOption[]
  technicianOptions: ReportOption[]
  clientNameById: Map<string, string>
  technicianNameById: Map<string, string>
  /** Indicadores gerais do mês (primeira visita / reincidência), do managerIndicators. */
  firstVisit: { current: number; total: number; rate: number }
  rework: { current: number; previous: number }
}

interface PeriodRange {
  start: Date
  end: Date
}

function periodRange(period: ReportPeriod): PeriodRange {
  const end = new Date()
  end.setHours(23, 59, 59, 999)
  const start = new Date(end)
  start.setDate(start.getDate() - (period - 1))
  start.setHours(0, 0, 0, 0)
  return { start, end }
}

function parseDbDate(value: unknown): Date | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

const fmtDate = (value: string | undefined): string => {
  if (!value) return '—'
  const date = parseDbDate(value) ?? new Date(`${value.slice(0, 10)}T12:00:00`)
  return Number.isNaN(date.getTime())
    ? '—'
    : date.toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })
}

const fmtMoney = (value: number): string =>
  new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value)

/** OS no período: abertura OU conclusão dentro da janela (cobre a Operação e o Faturamento). */
function ordersInPeriod(
  orders: ServiceOrder[],
  range: PeriodRange,
  clientId: string,
  technicianId: string,
): ServiceOrder[] {
  return orders.filter((order) => {
    if (clientId !== 'todos' && order.clientId !== clientId) return false
    if (technicianId !== 'todos' && order.technicianId !== technicianId) return false
    const opened = parseDbDate(order.openedAt)
    const concluded = parseDbDate(order.concludedAt)
    const inWindow =
      (opened !== null && opened >= range.start && opened <= range.end) ||
      (concluded !== null && concluded >= range.start && concluded <= range.end)
    return inWindow
  })
}

export const reportsService = {
  async load(filters: ReportFilters): Promise<ReportsData> {
    const [orders, clients, technicians, indicators] = await Promise.all([
      orderService.list(),
      clientService.list(),
      teamService.listAvailable(),
      loadManagerIndicators(),
    ])

    const range = periodRange(filters.period)
    const scoped = ordersInPeriod(orders, range, filters.clientId, filters.technicianId)

    const clientNameById = new Map(clients.map((client) => [client.id, client.name]))
    const technicianNameById = new Map(technicians.map((tech) => [tech.id, tech.name]))
    const clientName = (order: ServiceOrder): string =>
      clientNameById.get(order.clientId) ?? 'Cliente não localizado'
    const technicianName = (order: ServiceOrder): string =>
      technicianNameById.get(order.technicianId ?? '') ?? 'Não atribuído'

    // --- Operação ------------------------------------------------------------
    const operationRows: OperationRow[] = [...scoped]
      .sort((a, b) => (b.openedAt ?? '').localeCompare(a.openedAt ?? ''))
      .map((order) => {
        const sla = slaForOrder(order)
        return {
          os: order.id,
          cliente: clientName(order),
          tipo: order.type,
          status: order.status,
          prioridade: order.priority,
          tecnico: technicianName(order),
          abertura: fmtDate(order.openedAt),
          prazo: fmtDate(order.deadline),
          sla: sla.label,
        }
      })

    // --- Equipe: produtividade + primeira visita + reincidência (30 dias) ----
    const technicianIds = [...new Set(scoped.map((order) => order.technicianId ?? ''))].filter(
      Boolean,
    )
    const concludedAll = orders.filter((order) => CLOSED_STATUSES.includes(order.status))
    const firstVisitOf = (order: ServiceOrder): boolean => {
      const record = order as unknown as Record<string, unknown>
      const flag = record.firstVisitResolved
      if (typeof flag === 'boolean') return flag
      const visits = record.visitCount
      return typeof visits === 'number' ? visits <= 1 : true
    }
    const teamRows: TeamRow[] = technicianIds.map((technicianId) => {
      const concludedByTech = scoped.filter(
        (order) => order.technicianId === technicianId && order.concludedAt !== undefined,
      )
      const noPrazo = concludedByTech.filter(
        (order) =>
          order.concludedAt !== undefined &&
          (parseDbDate(order.concludedAt) ?? new Date()) <= parseDbDate(order.deadline),
      ).length
      const firstVisit = concludedByTech.filter(firstVisitOf).length
      const concludedTotal = concludedByTech.length
      // Reincidência do técnico: OS abertas nos 30 dias pós-conclusão, no mesmo ativo.
      const reincidentes = orders.filter((order) => {
        const opened = parseDbDate(order.openedAt)
        if (!opened || !order.assetId || order.technicianId !== technicianId) return false
        const prior = orders.find((candidate) => {
          if (candidate.id === order.id || candidate.assetId !== order.assetId) return false
          if (candidate.technicianId !== technicianId) return false
          const concludedAt = parseDbDate(candidate.concludedAt)
          if (!concludedAt) return false
          const diff = (opened.getTime() - concludedAt.getTime()) / 86_400_000
          return diff >= 0 && diff <= 30
        })
        return Boolean(prior)
      }).length
      return {
        tecnico: technicianNameById.get(technicianId) ?? technicianId,
        concluidas: concludedTotal,
        noPrazo,
        slaPct: concludedTotal ? Math.round((noPrazo / concludedTotal) * 100) : 0,
        primeiraVisita: firstVisit,
        primeiraVisitaPct: concludedTotal ? Math.round((firstVisit / concludedTotal) * 100) : 0,
        reincidentes,
      }
    })
    teamRows.sort((a, b) => b.concluidas - a.concluidas || a.tecnico.localeCompare(b.tecnico))

    // --- Faturamento: somente OS concluídas/faturadas com valor --------------
    const revenueRows: RevenueRow[] = scoped
      .filter((order) => order.status === 'Concluída' || order.status === 'Faturada')
      .filter((order) => {
        const concluded = parseDbDate(order.concludedAt)
        return concluded !== null && concluded >= range.start && concluded <= range.end
      })
      .sort((a, b) => (b.concludedAt ?? '').localeCompare(a.concludedAt ?? ''))
      .map((order) => ({
        os: order.id,
        cliente: clientName(order),
        tipo: order.type,
        tecnico: technicianName(order),
        status: order.status,
        conclusao: fmtDate(order.concludedAt),
        valor: fmtMoney(order.value ?? 0),
      }))

    const technicianOptions: ReportOption[] = technicians
      .map((tech) => ({ id: tech.id, label: tech.name }))
      .sort((a, b) => a.label.localeCompare(b.label))
    // Técnico que apareceu no período mas não está mais em listAvailable.
    for (const id of technicianIds) {
      if (!technicianNameById.has(id)) technicianOptions.push({ id, label: id })
    }

    return {
      operationRows,
      teamRows,
      revenueRows,
      clientOptions: clients
        .map((client) => ({ id: client.id, label: client.name }))
        .sort((a, b) => a.label.localeCompare(b.label)),
      technicianOptions,
      clientNameById,
      technicianNameById,
      firstVisit: {
        current: indicators.firstVisit.current,
        total: indicators.firstVisit.total,
        rate: indicators.firstVisit.currentRate,
      },
      rework: { current: indicators.rework.current, previous: indicators.rework.previous },
    }
  },
}
