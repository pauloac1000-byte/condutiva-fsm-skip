import type { OrderStatus } from '@/data/exampleData'

/**
 * Ciclo de vida das Ordens de Serviço: os 12 status operacionais, os estilos
 * dos badges (design system: verde-limão #B9D232, paleta neutra) e o semáforo
 * de SLA calculado contra o prazo da OS.
 *
 * Somente a camada de serviços altera o status (orderService.updateStatus);
 * este módulo é a única fonte de rótulos, cores e cálculo de SLA.
 */

/** Os 12 status do ciclo de vida da OS, na ordem exibida nos filtros. */
export const ORDER_STATUS_OPTIONS: OrderStatus[] = [
  'Aberta',
  'Em triagem',
  'Agendada',
  'A caminho',
  'Em execução',
  'Aguardando peça',
  'Aguardando entregáveis',
  'Em conferência',
  'Devolvida para correção',
  'Concluída',
  'Faturada',
  'Cancelada',
]

/**
 * Status encerrados: o semáforo de SLA não se aplica (verde neutro) e a
 * alteração de status volta a ser livre.
 */
export const CLOSED_STATUSES: OrderStatus[] = ['Concluída', 'Faturada', 'Cancelada']

/** Status que exigem a conferência dos entregáveis antes de serem abandonados. */
export const DELIVERABLE_GATED_STATUSES: OrderStatus[] = ['Concluída', 'Faturada']

/** Estilos dos badges de status (exportado para reuso no Painel). */
export const STATUS_STYLES: Record<OrderStatus, string> = {
  Aberta: 'border-[#6B6B6B]/25 bg-[#6B6B6B]/[0.10] text-[#4F4F4F]',
  'Em triagem': 'border-[#111311]/15 bg-[#111311]/[0.06] text-[#111311]',
  Agendada: 'border-[#111311]/15 bg-[#111311]/[0.06] text-[#111311]',
  'A caminho': 'border-[#00838F]/30 bg-[#00838F]/[0.12] text-[#00646E]',
  'Em execução': 'border-[#B9D232]/45 bg-[#B9D232]/[0.22] text-[#111311]',
  'Aguardando peça': 'border-[#E0A100]/35 bg-[#E0A100]/[0.14] text-[#7A5800]',
  'Aguardando entregáveis': 'border-[#E0A100]/35 bg-[#E0A100]/[0.14] text-[#7A5800]',
  'Em conferência': 'border-[#5B7FDB]/30 bg-[#5B7FDB]/[0.12] text-[#3B5BC4]',
  'Devolvida para correção': 'border-[#C62828]/30 bg-[#C62828]/[0.10] text-[#B32222]',
  Concluída: 'border-[#2E7D32]/25 bg-[#2E7D32]/[0.10] text-[#2E7D32]',
  Faturada: 'border-[#4D7C0F]/30 bg-[#4D7C0F]/[0.14] text-[#3C610C]',
  Cancelada: 'border-[#6B6B6B]/25 bg-[#6B6B6B]/[0.10] text-[#6B6B6B]',
}

/** Cores dos segmentos do gráfico de donut de status (Painel). */
export const STATUS_CHART_COLORS: Record<string, string> = {
  Aberta: '#6B6B6B',
  'Em triagem': '#4F4F4F',
  Agendada: '#111311',
  'A caminho': '#00838F',
  'Em execução': '#B9D232',
  'Aguardando peça': '#E0A100',
  'Aguardando entregáveis': '#C99700',
  'Em conferência': '#5B7FDB',
  'Devolvida para correção': '#C62828',
  Concluída: '#2E7D32',
  Faturada: '#4D7C0F',
  Cancelada: '#A9ACA2',
}

/** Rótulo e estilo do semáforo de SLA da OS. */
export type SlaLevel = 'verde' | 'amarelo' | 'vermelho'

export interface SlaInfo {
  level: SlaLevel
  label: string
  className: string
  /** Percentual do prazo decorrido (0–100+). */
  elapsedPct: number
}

const SLA_STYLES: Record<SlaLevel, string> = {
  verde: 'border-[#2E7D32]/25 bg-[#2E7D32]/[0.10] text-[#2E7D32]',
  amarelo: 'border-[#E0A100]/35 bg-[#E0A100]/[0.14] text-[#7A5800]',
  vermelho: 'border-[#C62828]/30 bg-[#C62828]/[0.12] text-[#B32222]',
}

const OPEN_SLA_LABEL: Record<SlaLevel, string> = {
  verde: 'SLA em dia',
  amarelo: 'SLA em atenção (≥70% do prazo)',
  vermelho: 'Prazo vencido',
}

/** Semáforo de SLA: verde, amarelo a 70% do prazo decorrido, vermelho vencido. */
export function slaForOrder(order: {
  deadline: string
  openedAt: string
  status: OrderStatus
}): SlaInfo {
  const closed = CLOSED_STATUSES.includes(order.status)
  const todayKey = new Date().toISOString().slice(0, 10)
  const overdue = !closed && order.deadline < todayKey
  if (overdue) {
    return {
      level: 'vermelho',
      label: OPEN_SLA_LABEL.vermelho,
      className: SLA_STYLES.vermelho,
      elapsedPct: 100,
    }
  }
  if (closed) {
    return { level: 'verde', label: 'Encerrada', className: SLA_STYLES.verde, elapsedPct: 100 }
  }
  const start = new Date(`${order.openedAt.slice(0, 10)}T12:00:00`).getTime()
  const end = new Date(`${order.deadline}T12:00:00`).getTime()
  const now = Date.now()
  const total = Math.max(end - start, 86_400_000)
  const elapsedPct = Math.max(0, Math.min(999, Math.round(((now - start) / total) * 100)))
  const level: SlaLevel = elapsedPct >= 70 ? 'amarelo' : 'verde'
  return { level, label: OPEN_SLA_LABEL[level], className: SLA_STYLES[level], elapsedPct }
}
