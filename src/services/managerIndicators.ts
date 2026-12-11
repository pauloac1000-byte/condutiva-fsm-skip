/**
 * Indicadores do mês (Gestor) — lê das coleções reais do PocketBase:
 * ordens_servico (conclusão, primeira visita, retrabalho), pessoas (nome do
 * técnico, via teamRemote) e ordem_aceites (aval do Gestor → data de validação).
 */
import { ordersRemote, type StoredOrder } from '@/services/orderRemote'
import { teamRemote } from '@/services/teamService'
import { aceitesRemote } from './managerAceites'

export interface TechnicianWeekCount {
  technicianId: string
  technicianName: string
  weeks: Array<{ label: string; count: number }>
  total: number
}

export interface MonthIndicators {
  /** Rótulo do mês, ex.: "dezembro de 2025". */
  monthLabel: string
  /** Rótulo do mês anterior, ex.: "novembro de 2025". */
  previousMonthLabel: string
  /** OS concluídas por técnico, por semana do mês. */
  perTechnicianWeek: TechnicianWeekCount[]
  /** OS resolvidas na primeira visita (taxa do mês e do mês anterior). */
  firstVisit: {
    current: number
    total: number
    currentRate: number
    previousRate: number
    currentCount: number
    previousCount: number
  }
  /** Nova OS no mesmo ativo em até 30 dias após uma OS concluída no ativo. */
  rework: { current: number; previous: number }
  /** Média de dias entre concluida_em e a validação (aval do Gestor). */
  validationDays: {
    current: number
    previous: number
    /** Concluídas no mês que já têm aval registrado. */
    count: number
    /** Concluídas no mês no total. */
    concludedCurrent: number
  }
}

function parseDbDate(value: unknown): Date | null {
  if (typeof value !== 'string' || !value.trim()) return null
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? null : date
}

function monthLabel(date: Date): string {
  const label = date.toLocaleDateString('pt-BR', { month: 'long', year: 'numeric' })
  return label.charAt(0).toUpperCase() + label.slice(1)
}

/** Segunda-feira da semana da data (chave AAAA-MM-DD). */
function weekStartOf(date: Date): string {
  const copy = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  const weekday = (copy.getDay() + 6) % 7
  copy.setDate(copy.getDate() - weekday)
  const year = copy.getFullYear()
  const month = String(copy.getMonth() + 1).padStart(2, '0')
  const day = String(copy.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Rótulo curto da semana, ex.: "01–07/dez". */
function weekLabel(weekStartKey: string): string {
  const start = new Date(`${weekStartKey}T12:00:00`)
  const end = new Date(start)
  end.setDate(end.getDate() + 6)
  const fmt = (d: Date) => d.toLocaleDateString('pt-BR', { day: '2-digit', month: 'short' })
  return `${fmt(start)}–${fmt(end)}`.replace('.', '')
}

function variation(current: number, previous: number): number {
  if (previous === 0) return current > 0 ? 100 : 0
  return Math.round(((current - previous) / previous) * 100)
}

function pct(part: number, total: number): number {
  return total > 0 ? Math.round((part / total) * 100) : 0
}

/** Nome do técnico via teamRemote (coleção pessoas; cache hidratado antes). */
function technicianNames(ids: string[]): Map<string, string> {
  const people = teamRemote.peek()
  const map = new Map<string, string>()
  for (const id of ids.filter(Boolean)) {
    map.set(id, people.find((person) => person.id === id)?.name || id)
  }
  return map
}

/**
 * Data de validação (aval do Gestor) por OS: linha "avali_gestor" com status
 * "aval" em ordem_aceites, chave = id do registro PocketBase da OS.
 */
function validationByPbId(
  rows: Array<{ ordemId: string; tipo: string; status: string; capturadoEm: string }>,
): Map<string, string> {
  const byOrder = new Map<string, string>()
  for (const row of rows) {
    if (row.tipo !== 'avali_gestor' || row.status !== 'aval') continue
    if (!row.ordemId || !row.capturadoEm) continue
    const existing = byOrder.get(row.ordemId)
    if (!existing || row.capturadoEm > existing) byOrder.set(row.ordemId, row.capturadoEm)
  }
  return byOrder
}

/** Variação em pontos percentuais da taxa de primeira visita. */
export function firstVisitVariation(indicator: MonthIndicators): number {
  return indicator.firstVisit.currentRate - indicator.firstVisit.previousRate
}

/** Variação percentual simples entre dois números. */
export function variationOf(current: number, previous: number): number {
  return variation(current, previous)
}

/**
 * Carrega os indicadores do mês corrente com comparação ao mês anterior.
 * @param reference data-base (padrão: hoje).
 */
export async function loadManagerIndicators(reference = new Date()): Promise<MonthIndicators> {
  const monthStart = new Date(reference.getFullYear(), reference.getMonth(), 1)
  const monthEnd = new Date(reference.getFullYear(), reference.getMonth() + 1, 0, 23, 59, 59)
  const previousStart = new Date(reference.getFullYear(), reference.getMonth() - 1, 1)
  const previousEnd = new Date(reference.getFullYear(), reference.getMonth(), 0, 23, 59, 59)

  await Promise.all([
    ordersRemote.ensureHydrated(),
    teamRemote.ensureHydrated(),
    aceitesRemote.ensureHydrated(),
  ])

  const orders = ordersRemote.peek()
  const validations = validationByPbId(aceitesRemote.peek())

  const inRange = (order: StoredOrder, start: Date, end: Date): boolean => {
    const at = parseDbDate(order.concludedAt)
    return order.status === 'Concluída' && at !== null && at >= start && at <= end
  }
  const currentConcluded = orders.filter((order) => inRange(order, monthStart, monthEnd))
  const previousConcluded = orders.filter((order) => inRange(order, previousStart, previousEnd))

  // --- (a) OS concluídas por técnico por semana -------------------------------
  const technicianIds = [...new Set(currentConcluded.map((order) => order.technicianId ?? ''))]
  const names = technicianNames(technicianIds)
  const weekStarts = [
    ...new Set(
      currentConcluded.map((order) => weekStartOf(parseDbDate(order.concludedAt) as Date)),
    ),
  ].sort()
  const perTechnicianWeek: TechnicianWeekCount[] = technicianIds.map((technicianId) => {
    const ofTechnician = currentConcluded.filter((order) => order.technicianId === technicianId)
    return {
      technicianId,
      technicianName: names.get(technicianId) ?? technicianId,
      weeks: weekStarts.map((weekStart) => ({
        label: weekLabel(weekStart),
        count: ofTechnician.filter(
          (order) => weekStartOf(parseDbDate(order.concludedAt) as Date) === weekStart,
        ).length,
      })),
      total: ofTechnician.length,
    }
  })
  perTechnicianWeek.sort((a, b) => b.total - a.total)

  // --- (b) resolvidas na primeira visita --------------------------------------
  // Flag gravada no registro da OS (resolvida_primeira_visita) ou, na falta,
  // concluída com até 1 visita registrada (visitas_quantidade).
  const firstVisitOf = (order: StoredOrder): boolean => {
    const record = order as unknown as Record<string, unknown>
    const flag = record.firstVisitResolved
    if (typeof flag === 'boolean') return flag
    const visits = record.visitCount
    return typeof visits === 'number' ? visits <= 1 : true
  }
  const fvCurrent = currentConcluded.filter(firstVisitOf).length
  const fvPrevious = previousConcluded.filter(firstVisitOf).length

  // --- (c) retrabalho: nova OS no mesmo ativo em até 30 dias -------------------
  // OS aberta no período sobre um ativo que teve OS concluída nos 30 dias antes.
  const reworkIn = (from: Date, to: Date): number => {
    let count = 0
    for (const order of orders) {
      const opened = parseDbDate(order.openedAt)
      if (!opened || opened < from || opened > to) continue
      if (!order.assetId) continue
      const hasPriorConcluded = orders.some((candidate) => {
        if (candidate.id === order.id || candidate.assetId !== order.assetId) return false
        const concludedAt = parseDbDate(candidate.concludedAt)
        if (!concludedAt) return false
        const diffDays = (opened.getTime() - concludedAt.getTime()) / 86_400_000
        return diffDays >= 0 && diffDays <= 30
      })
      if (hasPriorConcluded) count += 1
    }
    return count
  }
  const reworkCurrent = reworkIn(monthStart, monthEnd)
  const reworkPrevious = reworkIn(previousStart, previousEnd)

  // --- (d) dias entre conclusão e validação ------------------------------------
  const avgValidationDays = (list: StoredOrder[]): number => {
    const samples: number[] = []
    for (const order of list) {
      const validatedAt = validations.get(order.pbId)
      if (!validatedAt) continue
      const concludedAt = parseDbDate(order.concludedAt)
      const validated = parseDbDate(validatedAt)
      if (!concludedAt || !validated) continue
      const diff = (validated.getTime() - concludedAt.getTime()) / 86_400_000
      if (diff >= 0) samples.push(diff)
    }
    if (!samples.length) return 0
    return samples.reduce((sum, value) => sum + value, 0) / samples.length
  }

  return {
    monthLabel: monthLabel(monthStart),
    previousMonthLabel: monthLabel(previousStart),
    perTechnicianWeek,
    firstVisit: {
      current: fvCurrent,
      total: currentConcluded.length,
      currentRate: pct(fvCurrent, currentConcluded.length),
      previousRate: pct(fvPrevious, previousConcluded.length),
      currentCount: fvCurrent,
      previousCount: fvPrevious,
    },
    rework: { current: reworkCurrent, previous: reworkPrevious },
    validationDays: {
      current: Number(avgValidationDays(currentConcluded).toFixed(1)),
      previous: Number(avgValidationDays(previousConcluded).toFixed(1)),
      count: currentConcluded.filter((order) => validations.has(order.pbId)).length,
      concludedCurrent: currentConcluded.length,
    },
  }
}
