/**
 * "Roteiro do dia" — montagem LOCAL da rota do técnico/parceiro (sem IA).
 *
 * Fonte: a MESMA da tela "Minhas OS de hoje" (orderService.list, que respeita
 * a visibilidade por perfil; offline pega as OS guardadas no aparelho) + filtro
 * isTodayOrder. Ordenação: prioridade (Crítica→Baixa), depois prazo de SLA,
 * depois cidade/bairro do endereço.
 *
 * O link do Google Maps é de directions (api=1) com a primeira parada em
 * `destination` e as demais em `waypoints` (limite prático do Google: ~9).
 */
import type { ServiceOrder } from '@/services/orderService'
import { isTodayOrder, localDateKey } from '@/pages/MyTodayOrders'
import { priorityLabel } from '@/services/domainTypes'

/** Pesos de prioridade (menor = primeiro). Crítica primeiro. */
const PRIORITY_WEIGHT: Record<string, number> = {
  Crítica: 0,
  Alta: 1,
  Média: 2,
  Baixa: 3,
}

/** Endereço que a OS usa para navegação (mesma escolha da tela de hoje). */
export function roteiroAddress(order: ServiceOrder): string {
  return (order.plantAddress ?? order.location ?? '').trim()
}

/** Cidade/bairro aproximada do endereço (último trecho depois da vírgula). */
export function cidadeFromAddress(address: string): string {
  const parts = address
    .split(',')
    .map((part) => part.trim())
    .filter(Boolean)
  return parts.length > 1 ? parts[parts.length - 1] : (parts[0] ?? '')
}

/** Ordena: prioridade → prazo de SLA → cidade/bairro → número da OS. */
export function sortRoteiro(orders: ServiceOrder[]): ServiceOrder[] {
  return [...orders].sort((a, b) => {
    const priorityDiff = (PRIORITY_WEIGHT[a.priority] ?? 9) - (PRIORITY_WEIGHT[b.priority] ?? 9)
    if (priorityDiff !== 0) return priorityDiff
    const aDeadline = a.deadline || '9999-12-31'
    const bDeadline = b.deadline || '9999-12-31'
    if (aDeadline !== bDeadline) return aDeadline.localeCompare(bDeadline)
    const cidadeDiff = cidadeFromAddress(roteiroAddress(a)).localeCompare(
      cidadeFromAddress(roteiroAddress(b)),
      'pt-BR',
    )
    if (cidadeDiff !== 0) return cidadeDiff
    return a.id.localeCompare(b.id)
  })
}

/** Limite prático de paradas do link de directions do Google Maps. */
export const GOOGLE_MAX_STOPS = 9

/**
 * URL de directions: primeira parada em destination, restantes em waypoints
 * (máx. 9 paradas — o Google ignora o resto do link).
 */
export function mapsDirectionsUrl(addresses: string[]): string {
  const valid = addresses.map((a) => a.trim()).filter(Boolean)
  if (valid.length === 0) return ''
  const paradas = valid.slice(0, GOOGLE_MAX_STOPS)
  const destination = paradas[paradas.length - 1]
  const waypoints = paradas.slice(0, -1)
  const params = new URLSearchParams({
    api: '1',
    destination,
    travelmode: 'driving',
  })
  if (waypoints.length > 0) params.set('waypoints', waypoints.join('|'))
  return `https://www.google.com/maps/dir/?${params.toString()}`
}

/** Lista "de hoje" do próprio usuário, ordenada (mesma fonte de Minhas OS). */
export async function carregarRoteiroDoDia(technicianId?: string): Promise<ServiceOrder[]> {
  const { orderService } = await import('@/services/orderService')
  const all = await orderService.list()
  const mine = all.filter((order) => {
    if (technicianId && order.technicianId !== technicianId) return false
    return isTodayOrder(order, localDateKey())
  })
  return sortRoteiro(mine)
}

/** Texto da resposta do Assistente com a lista e o aviso do Google. */
export function roteiroReply(orders: ServiceOrder[], today: string): string {
  if (orders.length === 0) {
    return 'Você não tem ordens de serviço para hoje.'
  }
  const linhas = orders.map((order, index) => {
    const address = roteiroAddress(order)
    const cidade = cidadeFromAddress(address)
    return (
      `${index + 1}. ${order.id} — ${priorityLabel(order.priority)} · ` +
      `prazo SLA ${order.deadline || '—'}${cidade ? ` · ${cidade}` : ''}\n` +
      `   ${order.type}${order.clientName ? ` · ${order.clientName}` : ''}` +
      `${address ? ` — ${address}` : ''}`
    )
  })
  const aviso =
    orders.length > GOOGLE_MAX_STOPS
      ? `\n\nO Google Maps abre com as primeiras ${GOOGLE_MAX_STOPS} paradas — as outras ${orders.length - GOOGLE_MAX_STOPS} ficam de fora do link.`
      : ''
  return (
    `Roteiro de ${today} — ${orders.length} OS, na ordem de parada ` +
    `(prioridade → prazo de SLA → cidade):\n\n${linhas.join('\n')}${aviso}`
  )
}
