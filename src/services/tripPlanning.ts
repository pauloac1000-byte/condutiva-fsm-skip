import { exampleData } from '@/data/demoData'
import type { OrderStatus, Priority } from '@/services/domainTypes'
import { canViewOrder, currentAccessContext, PermissionDeniedError } from '@/services/accessControl'
import { agendaService, appendTripHistory, canEditAgenda } from '@/services/agendaService'
import { plantForOrder } from '@/services/technicianSuggestion'
import { simulateLatency } from '@/services/serviceUtils'

/**
 * Planejamento de VIAGEM REGIONAL (agrupamento de atendimentos por região).
 *
 * Este projeto não tem backend, então não há roteamento por API de mapas.
 * O cálculo é OFFLINE: tabela embutida de coordenadas (lat/lon) das cidades
 * dos dados de exemplo (plantas e bases dos técnicos), distância de reta
 * (haversine) convertida em km de estrada por fator regional e horas por
 * velocidade média. Cidade fora da tabela cai para a média regional.
 * Quando houver backend, estes métodos trocam por chamadas de API real —
 * a assinatura do serviço já é async para essa troca ser transparente.
 *
 * Regras respeitadas: agendar viagem NÃO muda o status das OS (usa o mesmo
 * agendaService.schedule) e NÃO altera a lógica de sugestão de técnico.
 */

/** Velocidade média em estrada (km/h), já considerando pausas. */
const AVG_SPEED_KMH = 70
/** Limite de horas de estrada por diária: acima disso, pernoite (+1 diária). */
const DAY_LIMIT_HOURS = 10
/** Fallbacks de distância quando a cidade não está na tabela de coordenadas. */
const SAME_UF_AVG_KM = 140
const SAME_REGION_AVG_KM = 650
const CROSS_REGION_AVG_KM = 1500
/** Custo padrão quando o cadastro do técnico não traz os valores. */
const DEFAULT_COST_PER_KM = 1.2
const DEFAULT_TRAVEL_DAY_RATE = 320
/** Taxa fixa local do parceiro por atendimento (deslocamento curto embutido). */
export const PARTNER_LOCAL_FEE_PER_ORDER = 480

/** Fator de sinuosidade da estrada por região do país. */
const REGION_ROAD_FACTOR: Record<string, number> = {
  Sul: 1.3,
  Sudeste: 1.3,
  'Centro-Oeste': 1.3,
  Nordeste: 1.25,
  Norte: 1.35,
}
const DEFAULT_ROAD_FACTOR = 1.3

/** Região do país por UF (tabela própria do módulo de viagens). */
const UF_REGION: Record<string, string> = {
  AC: 'Norte',
  AL: 'Nordeste',
  AP: 'Norte',
  AM: 'Norte',
  BA: 'Nordeste',
  CE: 'Nordeste',
  DF: 'Centro-Oeste',
  ES: 'Sudeste',
  GO: 'Centro-Oeste',
  MA: 'Nordeste',
  MT: 'Centro-Oeste',
  MS: 'Centro-Oeste',
  MG: 'Sudeste',
  PA: 'Norte',
  PB: 'Nordeste',
  PR: 'Sul',
  PE: 'Nordeste',
  PI: 'Nordeste',
  RJ: 'Sudeste',
  RN: 'Nordeste',
  RS: 'Sul',
  RO: 'Norte',
  RR: 'Norte',
  SC: 'Sul',
  SP: 'Sudeste',
  SE: 'Nordeste',
  TO: 'Norte',
}

/** UF da cidade base de cada pessoa da equipe de exemplo. */
const BASE_CITY_UF: Record<string, string> = {
  Campinas: 'SP',
  Sorocaba: 'SP',
  'Belo Horizonte': 'MG',
  Curitiba: 'PR',
  'Porto Alegre': 'RS',
  Cuiabá: 'MT',
  Rondonópolis: 'MT',
  Goiânia: 'GO',
  'Rio Verde': 'GO',
}

interface CityCoord {
  lat: number
  lon: number
}

/** Coordenadas das cidades presentes nos dados de exemplo (plantas e bases). */
const CITY_COORDS: Record<string, CityCoord> = {
  sorriso: { lat: -12.5453, lon: -55.7113 },
  rioverde: { lat: -17.7923, lon: -50.9256 },
  campinas: { lat: -22.9056, lon: -47.0608 },
  paulinia: { lat: -22.7611, lon: -47.1542 },
  sorocaba: { lat: -23.5475, lon: -47.3972 },
  jundiai: { lat: -23.1857, lon: -46.8971 },
  itupeva: { lat: -23.1551, lon: -47.0789 },
  uberlandia: { lat: -18.9186, lon: -48.2831 },
  belohorizonte: { lat: -19.9167, lon: -43.9345 },
  cascavel: { lat: -24.9555, lon: -53.4552 },
  londrina: { lat: -23.3045, lon: -51.1696 },
  ranchoalegredoeste: { lat: -24.1192, lon: -53.2886 },
  joinville: { lat: -26.3045, lon: -48.8487 },
  curitiba: { lat: -25.4284, lon: -49.2733 },
  portoalegre: { lat: -30.0346, lon: -51.2177 },
  erebango: { lat: -27.6236, lon: -52.6197 },
  ipirangadosul: { lat: -27.7089, lon: -52.5683 },
  cuiaba: { lat: -15.6014, lon: -56.0979 },
  rondonopolis: { lat: -16.4075, lon: -54.6461 },
  goiania: { lat: -16.6869, lon: -49.2648 },
}

function normalizeCity(city: string): string {
  return city
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z]/g, '')
}

function regionOfUf(uf: string): string | undefined {
  return UF_REGION[uf]
}

/** Distância de reta (haversine) entre duas coordenadas, em km. */
function haversineKm(a: CityCoord, b: CityCoord): number {
  const radius = 6371
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLon = toRad(b.lon - a.lon)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 2 * radius * Math.asin(Math.sqrt(h))
}

/** Distância km de estrada entre dois pontos (cidade+UF), com fallback. */
export function roadKmBetween(
  a: { city: string; uf: string },
  b: { city: string; uf: string },
): number {
  const ca = CITY_COORDS[normalizeCity(a.city)]
  const cb = CITY_COORDS[normalizeCity(b.city)]
  if (ca && cb) {
    const factor = REGION_ROAD_FACTOR[regionOfUf(a.uf) ?? ''] ?? DEFAULT_ROAD_FACTOR
    return Math.round(haversineKm(ca, cb) * factor)
  }
  // Média regional quando a cidade não está na tabela.
  if (a.uf && a.uf === b.uf) return SAME_UF_AVG_KM
  if (a.uf && b.uf && regionOfUf(a.uf) === regionOfUf(b.uf)) return SAME_REGION_AVG_KM
  return CROSS_REGION_AVG_KM
}

/** Horas de estrada para uma distância, pela velocidade média. */
export function roadHours(km: number): number {
  return Math.round((km / AVG_SPEED_KMH) * 10) / 10
}

/** Diárias previstas: 1 até ~10 h de estrada; +1 diária por pernoite. */
export function dailyRatesFor(hours: number): number {
  if (hours <= DAY_LIMIT_HOURS) return 1
  return Math.ceil(hours / DAY_LIMIT_HOURS)
}

/** Ponto de atendimento da OS (cidade/UF da planta, com fallback pelo local). */
export interface TripPlace {
  city: string
  uf: string
  plantId?: string
}

function placeForOrder(orderId: string): TripPlace {
  const order = exampleData.orders.find((item) => item.id === orderId)
  if (!order) return { city: 'Origem não informada', uf: '' }
  const plant = plantForOrder(order)
  if (plant) return { city: plant.city, uf: plant.state, plantId: plant.id }
  const match = order.location.match(/\/([A-Z]{2})\s*$/)
  if (match) return { city: order.location.replace(/\/[A-Z]{2}\s*$/, '').trim(), uf: match[1] }
  return { city: order.location || 'Local não informado', uf: '' }
}

/** Outra OS aberta da mesma região que pode entrar na viagem. */
export interface TripCandidate {
  orderId: string
  clientName: string
  plantName: string
  city: string
  uf: string
  priority: Priority
  status: OrderStatus
  deadline: string
  openedAt: string
}

/** Trecho da rota da viagem (base → visitas → volta à base). */
export interface TripLeg {
  from: string
  to: string
  /** OS atendida no destino (undefined no trecho de volta à base). */
  toOrderId?: string
  km: number
  hours: number
}

/** Visita da viagem (a OS principal e as incluídas), já na ordem da rota. */
export interface TripVisit {
  orderId: string
  isMain: boolean
  clientName: string
  plantName: string
  city: string
  uf: string
  deadline: string
}

export interface TripCostOption {
  kind: 'interno' | 'parceiro'
  label: string
  km: number
  dailyRates: number
  cost: number
  detail: string
}

export interface TripPlan {
  technicianId: string
  technicianName: string
  technicianType: 'Interno' | 'Parceiro'
  baseCity: string
  visits: TripVisit[]
  legs: TripLeg[]
  totalKm: number
  totalHours: number
  dailyRates: number
  internalCost: TripCostOption
  partnerCost: TripCostOption
  /** Qual opção sai mais barata para esta viagem. */
  cheaper: 'interno' | 'parceiro'
}

/** OS cuja planta está na mesma UF da OS principal e ainda sem agendamento. */
const TRIP_ELIGIBLE_STATUSES = [
  'Aberta',
  'Em triagem',
  'Orçamentada',
  'Aguardando aprovação',
  'Aprovada',
  'Devolvida para correção',
] as const

/**
 * Roteia as visitas pelo vizinho mais próximo, partindo da base do técnico,
 * e calcula distâncias, horas, diárias e a comparação de custo.
 */
export function planTrip(options: {
  orderId: string
  includedOrderIds: string[]
  technicianId: string
}): TripPlan {
  const main = exampleData.orders.find((item) => item.id === options.orderId)
  if (!main) throw new Error('Ordem de serviço não encontrada.')
  const member = exampleData.team.find((item) => item.id === options.technicianId && item.active)
  if (!member) throw new Error('Técnico não encontrado na equipe ativa.')

  const mainClient = exampleData.clients.find((item) => item.id === main.clientId)
  const baseUf = BASE_CITY_UF[member.baseCity] ?? member.states[0] ?? ''
  const base = { city: member.baseCity, uf: baseUf }

  const visits: TripVisit[] = [
    {
      orderId: main.id,
      isMain: true,
      clientName: main.clientName ?? mainClient?.name ?? 'Cliente',
      plantName: main.plantName ?? '',
      city: placeForOrder(main.id).city,
      uf: placeForOrder(main.id).uf,
      deadline: main.deadline,
    },
  ]
  for (const id of options.includedOrderIds) {
    if (id === main.id) continue
    const order = exampleData.orders.find((item) => item.id === id)
    if (!order) continue
    const place = placeForOrder(id)
    const client = exampleData.clients.find((item) => item.id === order.clientId)
    visits.push({
      orderId: order.id,
      isMain: false,
      clientName: order.clientName ?? client?.name ?? 'Cliente',
      plantName: order.plantName ?? '',
      city: place.city,
      uf: place.uf,
      deadline: order.deadline,
    })
  }

  // Vizinho mais próximo a partir da base.
  const remaining = [...visits]
  const ordered: TripVisit[] = []
  let current = base
  while (remaining.length > 0) {
    let bestIndex = 0
    let bestKm = Number.POSITIVE_INFINITY
    for (let i = 0; i < remaining.length; i += 1) {
      const km = roadKmBetween(current, remaining[i])
      if (km < bestKm) {
        bestKm = km
        bestIndex = i
      }
    }
    const [next] = remaining.splice(bestIndex, 1)
    ordered.push(next)
    current = next
  }

  const legs: TripLeg[] = []
  let cursor = base
  for (const visit of ordered) {
    const km = roadKmBetween(cursor, visit)
    legs.push({
      from: cursor.city,
      to: visit.city,
      toOrderId: visit.orderId,
      km,
      hours: roadHours(km),
    })
    cursor = visit
  }
  const returnKm = roadKmBetween(cursor, base)
  legs.push({ from: cursor.city, to: base.city, km: returnKm, hours: roadHours(returnKm) })

  const totalKm = legs.reduce((sum, leg) => sum + leg.km, 0)
  const totalHours = roadHours(totalKm)
  const dailyRates = dailyRatesFor(totalHours)

  const costPerKm = member.costPerKm ?? DEFAULT_COST_PER_KM
  const dayRate = member.travelDayRate ?? DEFAULT_TRAVEL_DAY_RATE
  const internalTotal = Math.round(totalKm * costPerKm + dailyRates * dayRate)
  const internalCost: TripCostOption = {
    kind: 'interno',
    label: `Técnico interno (${member.baseCity})`,
    km: totalKm,
    dailyRates,
    cost: internalTotal,
    detail: `R$ ${costPerKm.toFixed(2).replace('.', ',')}/km × ${totalKm} km + ${dailyRates} diária${dailyRates > 1 ? 's' : ''} × R$ ${dayRate}`,
  }

  const partnerTotal = PARTNER_LOCAL_FEE_PER_ORDER * ordered.length
  const partnerCost: TripCostOption = {
    kind: 'parceiro',
    label: 'Parceiro local na região',
    km: 0,
    dailyRates: 0,
    cost: partnerTotal,
    detail: `Taxa fixa local de R$ ${PARTNER_LOCAL_FEE_PER_ORDER} por atendimento × ${ordered.length} OS — sem deslocamento longo nem diárias`,
  }

  return {
    technicianId: member.id,
    technicianName: member.name,
    technicianType: member.type,
    baseCity: member.baseCity,
    visits: ordered,
    legs,
    totalKm,
    totalHours,
    dailyRates,
    internalCost,
    partnerCost,
    cheaper: internalTotal <= partnerTotal ? 'interno' : 'parceiro',
  }
}

export const tripPlanningService = {
  /**
   * Outras OS abertas (incluindo preventivas) da MESMA REGIÃO (mesma UF da
   * planta da OS principal) que podem entrar na viagem. O Líder escolhe
   * quais incluir — nada é incluído automaticamente.
   */
  async regionalCandidates(orderId: string): Promise<TripCandidate[]> {
    await simulateLatency()
    const context = currentAccessContext()
    if (!canEditAgenda(context)) {
      throw new PermissionDeniedError(
        'Apenas o Líder Técnico ou o Gestor planeja viagens regionais.',
      )
    }
    const main = exampleData.orders.find((item) => item.id === orderId)
    if (!main || !canViewOrder(context, main)) {
      throw new Error('Ordem de serviço não encontrada.')
    }
    const uf = placeForOrder(orderId).uf
    if (!uf) return []
    return exampleData.orders
      .filter((order) => order.id !== orderId)
      .filter((order) => canViewOrder(context, order))
      .filter((order) => !order.scheduledAt)
      .filter((order) => (TRIP_ELIGIBLE_STATUSES as readonly string[]).includes(order.status))
      .filter((order) => placeForOrder(order.id).uf === uf)
      .map((order) => {
        const place = placeForOrder(order.id)
        const client = exampleData.clients.find((item) => item.id === order.clientId)
        return {
          orderId: order.id,
          clientName: order.clientName ?? client?.name ?? 'Cliente',
          plantName: order.plantName ?? '',
          city: place.city,
          uf: place.uf,
          priority: order.priority,
          status: order.status,
          deadline: order.deadline,
          openedAt: order.openedAt,
        }
      })
      .sort((a, b) => a.deadline.localeCompare(b.deadline) || a.orderId.localeCompare(b.orderId))
  },

  /** Plano da viagem (rota, totais e custos) para o técnico escolhido. */
  async plan(orderId: string, includedOrderIds: string[], technicianId: string): Promise<TripPlan> {
    await simulateLatency()
    return planTrip({ orderId, includedOrderIds, technicianId })
  },

  /**
   * Agenda a OS principal e as incluídas para o técnico/dia escolhido,
   * reutilizando o agendamento da Agenda (status das OS intocado) e
   * registrando no histórico de cada OS que ela entrou na viagem regional.
   */
  async scheduleTrip(input: {
    orderId: string
    includedOrderIds: string[]
    technicianId: string
    technicianName: string
    date: string
  }): Promise<{ scheduledCount: number }> {
    await simulateLatency()
    const context = currentAccessContext()
    if (!canEditAgenda(context)) {
      throw new PermissionDeniedError(
        'Apenas o Líder Técnico ou o Gestor planeja viagens regionais.',
      )
    }
    const ids = [input.orderId, ...input.includedOrderIds.filter((id) => id !== input.orderId)]
    for (const id of ids) {
      await agendaService.schedule(id, input.technicianId, input.technicianName, input.date)
    }
    for (const id of ids) {
      const others = ids.filter((other) => other !== id)
      appendTripHistory(
        id,
        `entrou na viagem regional de ${input.date} com ${input.technicianName} junto das OS ${others.join(', ')}`,
        context.userName,
      )
    }
    return { scheduledCount: ids.length }
  },
}
