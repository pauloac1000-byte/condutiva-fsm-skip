/**
 * Estoque & Peças do Condutiva FSM (sem banco — persistência local no padrão
 * do agendaService): peças do almoxarifado Paulínia e do veículo de cada
 * técnico, com transferência entre locais, histórico de movimentações e
 * baixa automática quando a peça é registrada numa OS (chamada por
 * orderDeliverablesService.saveExecutionLog — nada muda na UI do técnico).
 *
 * Permissões (accessControl):
 * - gestor: vê tudo e edita (peças, saldos, transferências)
 * - lider: vê tudo, edita peças e faz transferências
 * - tecnico: apenas leitura do saldo do próprio veículo
 * - comercial e parceiro: sem acesso ao módulo
 */
import { exampleData } from '@/data/exampleData'
import {
  PermissionDeniedError,
  currentAccessContext,
  type AccessContext,
} from '@/services/accessControl'
import { ValidationError } from '@/services/clientService'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'
import { inventoryStore } from './inventoryTypes'
import {
  persistInventory,
  restorePersisted,
  type Part,
  type PartInput,
  type PartMovement,
  type PartStock,
  type PartView,
} from './inventoryStore'

export type { Part, PartInput, PartMovement, PartStock, PartView }

/** Local fixo do almoxarifado (id estável usado em saldos e movimentações). */
export const WAREHOUSE_ID = 'almox-paulinia'

/** Rótulo do almoxarifado exibido na interface. */
export const WAREHOUSE_LABEL = 'Almoxarifado Paulínia'

/* ------------------------------------------------------------------ */
/* Locais                                                              */
/* ------------------------------------------------------------------ */

/** Local de estoque: almoxarifado ou veículo de um técnico. */
export interface StockLocation {
  id: string
  label: string
  /** 'almoxarifado' | 'veiculo' */
  kind: 'almoxarifado' | 'veiculo'
  /** Id do membro da equipe quando o local é o veículo dele. */
  technicianId?: string
}

/** Id do local de veículo de um técnico: "veic-<id do técnico>". */
export function vehicleLocationId(technicianId: string): string {
  return `veic-${technicianId}`
}

/** Rótulo do local de veículo, no padrão "Veículo — <nome do técnico>". */
export function vehicleLocationLabel(technicianName: string): string {
  return `Veículo — ${technicianName}`
}

/** Locais de estoque existentes: almoxarifado + veículo dos técnicos ativos. */
export function stockLocations(): StockLocation[] {
  const locations: StockLocation[] = [
    { id: WAREHOUSE_ID, label: WAREHOUSE_LABEL, kind: 'almoxarifado' },
  ]
  for (const member of exampleData.team) {
    if (member.active && member.type === 'Interno') {
      locations.push({
        id: vehicleLocationId(member.id),
        label: vehicleLocationLabel(member.name),
        kind: 'veiculo',
        technicianId: member.id,
      })
    }
  }
  return locations
}

/** Local de estoque a partir do id (undefined quando não existe). */
export function locationById(locationId: string): StockLocation | undefined {
  return stockLocations().find((location) => location.id === locationId)
}

/* ------------------------------------------------------------------ */
/* Alertas de ponto de reposição                                       */
/* ------------------------------------------------------------------ */

/**
 * Alertas de estoque já emitidos nesta sessão: evita duplicar o alerta do
 * sino para a mesma peça enquanto o saldo não sobe acima do ponto.
 */
const emittedLowStockAlerts = new Set<string>()

function lowStockDescription(part: Part, total: number): string {
  const zeros = stockLocations()
    .filter((location) => location.kind === 'veiculo')
    .filter((location) => (inventoryStore.stock[part.id]?.[location.id] ?? 0) <= 0)
    .map((location) => location.label)
  return (
    `${part.description} está com saldo total de ${total} unidade(s), ` +
    `abaixo do ponto de reposição (${part.reorderPoint}).` +
    (zeros.length > 0 ? ` Local sem saldo: ${zeros.join(', ')}.` : '')
  )
}

/**
 * Gera o alerta de ponto de reposição (no mesmo canal dos demais alertas
 * operacionais, visível a Gestor e Líder) quando o saldo total da peça fica
 * abaixo do ponto. Id estável por peça — não duplica a cada baixa.
 */
function notifyLowStockIfNeeded(part: Part, total: number): void {
  if (part.reorderPoint <= 0) return
  if (total >= part.reorderPoint) return
  const alertId = `alerta-estoque-${part.id}`
  const existing = exampleData.alerts.find((alert) => alert.id === alertId)
  if (existing) {
    existing.description = lowStockDescription(part, total)
    existing.date = new Date().toISOString()
    return
  }
  emittedLowStockAlerts.add(alertId)
  exampleData.alerts.unshift({
    id: alertId,
    type: 'Estoque',
    severity: 'warning',
    title: `Ponto de reposição atingido — ${part.code}`,
    description: lowStockDescription(part, total),
    date: new Date().toISOString(),
    read: false,
  })
}

/* ------------------------------------------------------------------ */
/* Permissões                                                          */
/* ------------------------------------------------------------------ */

/** Perfis que veem o módulo de estoque (comercial e parceiro não veem). */
const INVENTORY_VIEW_PROFILES: Array<AccessContext['profile']> = ['gestor', 'lider', 'tecnico']

/** Perfis que criam/editam peças e movimentam saldo. */
const INVENTORY_WRITE_PROFILES: Array<AccessContext['profile']> = ['gestor', 'lider']

function requireInventoryAccess(context: AccessContext): void {
  if (!INVENTORY_VIEW_PROFILES.includes(context.profile)) {
    throw new PermissionDeniedError('Seu perfil não tem acesso ao módulo Estoque & Peças.')
  }
}

function requireInventoryWrite(context: AccessContext): void {
  if (!INVENTORY_WRITE_PROFILES.includes(context.profile)) {
    throw new PermissionDeniedError(
      'Apenas o Gestor e o Líder Técnico movimentam o estoque (criar, editar e transferir).',
    )
  }
}

/** Recorte por perfil: técnico vê apenas o próprio veículo (e sem custo). */
function restrictView(part: PartView, context: AccessContext): PartView {
  if (context.profile !== 'tecnico') return part
  const myLocationId = context.technicianId ? vehicleLocationId(context.technicianId) : undefined
  const stock: PartStock = {}
  if (myLocationId) stock[myLocationId] = part.stock[myLocationId] ?? 0
  return { ...part, stock, totalStock: stock[myLocationId ?? ''] ?? 0, cost: 0 }
}

/* ------------------------------------------------------------------ */
/* Helpers de saldo e histórico                                        */
/* ------------------------------------------------------------------ */

function stockOf(partId: string): PartStock {
  return (inventoryStore.stock[partId] ??= {})
}

function addStock(partId: string, locationId: string, delta: number): void {
  const stock = stockOf(partId)
  stock[locationId] = Math.max(0, (stock[locationId] ?? 0) + delta)
}

function findPart(partId: string): Part {
  const part = inventoryStore.parts.find((item) => item.id === partId)
  if (!part) throw new ValidationError('Peça não encontrada no estoque.')
  return part
}

function pushMovement(movement: Omit<PartMovement, 'id' | 'date'>): PartMovement {
  const full: PartMovement = {
    ...movement,
    id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    date: new Date().toISOString(),
  }
  inventoryStore.movements.unshift(full)
  return full
}

function partView(part: Part): PartView {
  const stock = cloneValue(stockOf(part.id))
  const total = stockLocations().reduce((sum, location) => sum + (stock[location.id] ?? 0), 0)
  return {
    ...cloneValue(part),
    stock,
    totalStock: total,
    low: total < part.reorderPoint,
  }
}

function validatePartInput(input: PartInput, idToIgnore?: string): void {
  const code = input.code.trim()
  const description = input.description.trim()
  if (!code) throw new ValidationError('Código da peça é obrigatório.')
  if (!description) throw new ValidationError('Descrição da peça é obrigatória.')
  if (!Number.isFinite(input.cost) || input.cost < 0) {
    throw new ValidationError('Custo deve ser um número maior ou igual a zero.')
  }
  if (!Number.isFinite(input.reorderPoint) || input.reorderPoint < 0) {
    throw new ValidationError('Ponto de reposição deve ser um número maior ou igual a zero.')
  }
  const duplicate = inventoryStore.parts.some(
    (part) => part.id !== idToIgnore && part.code.toLowerCase() === code.toLowerCase(),
  )
  if (duplicate) throw new ValidationError('Já existe uma peça com este código.')
}

/** A peça já é conhecida do estoque pelo nome/código (baixa pelo registro da OS). */
function findPartByName(name: string): Part | undefined {
  const target = name.trim().toLowerCase()
  if (!target) return undefined
  return inventoryStore.parts.find(
    (part) =>
      part.description.toLowerCase() === target ||
      part.code.toLowerCase() === target ||
      part.description.toLowerCase().includes(target) ||
      target.includes(part.description.toLowerCase()),
  )
}

/** Local de baixa de uma OS: veículo do técnico atribuído ou o almoxarifado. */
function locationForOrder(technicianId?: string): string {
  if (technicianId && locationById(vehicleLocationId(technicianId))) {
    return vehicleLocationId(technicianId)
  }
  return WAREHOUSE_ID
}

/* ------------------------------------------------------------------ */
/* Reserva de peças por OS                                             */
/* ------------------------------------------------------------------ */

/**
 * Reserva de peças na confirmação do agendamento (modelo escolhido: DEBÍTO
 * DIRETO do veículo do técnico, como a baixa da execução — simples e
 * coerente com o serviço de inventário; a OS fica registrada na movimentação
 * como destino a retirada, sem estoque "em reserva" fantasma).
 */
export interface PartReservation {
  partId: string
  code: string
  description: string
  quantity: number
  /** Saldo no veículo no momento da confirmação. */
  availableAtVehicle: number
  /** Unidades debitadas do veículo (≤ quantity). */
  reserved: number
  /** Unidades sem saldo no veículo (o aviso cita exatamente este número). */
  missing: number
  /** Saldo no almoxarifado, para orientar a retirada do que falta. */
  availableAtWarehouse: number
}

/** Reservas por OS (persistidas junto com o estoque — ver inventoryStore). */
export interface StoredOrderReservation {
  orderId: string
  technicianId: string
  date: string
  createdBy: string
  createdAt: string
  items: PartReservation[]
}

/** Persistência local das reservas (mesma chave/ritmo do estoque). */
const RESERVATION_KEY = 'condutiva-fsm-part-reservations'

let reservationsRestored = false

/** Reaplica as reservas persistidas (idempotente). */
function restoreReservations(): void {
  if (reservationsRestored) return
  reservationsRestored = true
  try {
    const raw = window.localStorage.getItem(RESERVATION_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as { reservations: StoredOrderReservation[] }
    if (Array.isArray(parsed.reservations)) orderReservations = parsed.reservations
  } catch {
    // Sem persistência local: reservas só em memória.
  }
}

/** Grava as reservas no localStorage (silencioso quando indisponível). */
function persistReservations(): void {
  try {
    window.localStorage.setItem(
      RESERVATION_KEY,
      JSON.stringify({ reservations: orderReservations }),
    )
  } catch {
    // Sem persistência local disponível.
  }
}

/** Reservas ativas por OS (a última confirmação de cada OS substitui a anterior). */
let orderReservations: StoredOrderReservation[] = []

/** Reservas de uma OS (lista vazia quando não há). */
export function reservationsForOrder(orderId: string): StoredOrderReservation[] {
  restoreReservations()
  return orderReservations.filter((entry) => entry.orderId === orderId)
}

/**
 * Confirma a reserva das peças sugeridas ao agendar a OS: debita o saldo do
 * VEÍCULO do técnico (movimentação "baixa-os" com orderId) quando há saldo;
 * o que falta fica registrado como "reserva pendente de retirada no
 * almoxarifado" na movimentação e no retorno — o agendamento não é bloqueado.
 * Apenas gestor/líder reservam (a UI já restringe; o serviço revalida).
 */
export async function reservePartsForOrder(input: {
  orderId: string
  technicianId: string
  date: string
  items: Array<{ partId: string; quantity: number }>
}): Promise<PartReservation[]> {
  restorePersisted()
  restoreReservations()
  const context = currentAccessContext()
  if (!INVENTORY_WRITE_PROFILES.includes(context.profile)) {
    throw new PermissionDeniedError('Apenas o Gestor e o Líder Técnico reservam peças da agenda.')
  }
  const vehicleId = vehicleLocationId(input.technicianId)
  const vehicle = locationById(vehicleId)
  const results: PartReservation[] = []
  for (const item of input.items) {
    const quantity = Math.floor(item.quantity)
    if (!Number.isFinite(quantity) || quantity <= 0) continue
    const part = findPart(item.partId)
    const availableAtVehicle = vehicle ? (stockOf(part.id)[vehicle.id] ?? 0) : 0
    const reserved = Math.min(availableAtVehicle, quantity)
    if (reserved > 0) {
      addStock(part.id, vehicle.id, -reserved)
      pushMovement({
        partId: part.id,
        kind: 'baixa-os',
        quantity: reserved,
        fromLocationId: vehicle.id,
        orderId: input.orderId,
        author: context.userName,
        note: 'Reserva para a OS agendada (débito do veículo do técnico)',
      })
    }
    const missing = quantity - reserved
    if (missing > 0) {
      pushMovement({
        partId: part.id,
        kind: 'ajuste',
        quantity: missing,
        fromLocationId: vehicle.id,
        orderId: input.orderId,
        author: context.userName,
        note: 'Reserva pendente de retirada no almoxarifado — saldo insuficiente no veículo',
      })
    }
    results.push({
      partId: part.id,
      code: part.code,
      description: part.description,
      quantity,
      availableAtVehicle,
      reserved,
      missing,
      availableAtWarehouse: stockOf(part.id)[WAREHOUSE_ID] ?? 0,
    })
    notifyLowStockIfNeeded(part, partView(part).totalStock)
  }
  orderReservations = [
    ...orderReservations.filter((entry) => entry.orderId !== input.orderId),
    {
      orderId: input.orderId,
      technicianId: input.technicianId,
      date: input.date,
      createdBy: context.userName,
      createdAt: new Date().toISOString(),
      items: results,
    },
  ]
  persistReservations()
  persistInventory()
  return cloneValue(results)
}
