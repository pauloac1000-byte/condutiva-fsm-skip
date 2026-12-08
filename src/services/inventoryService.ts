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
/* Baixa automática de peças na execução da OS                          */
/* ------------------------------------------------------------------ */

export interface ConsumePartsInput {
  orderId: string
  technicianId?: string
  parts: Array<{ id?: string; name: string; quantity: number }>
  author: string
}

/**
 * Baixa automática das peças registradas na execução da OS (chamada por
 * orderDeliverablesService.saveExecutionLog, bastidores): cada peça é casada
 * por id/nome/código com o cadastro e debitada do VEÍCULO do técnico da OS
 * (ou do almoxarifado Paulínia quando a OS não tem técnico). Nunca lança por
 * falta de saldo: o que não existe vira movimentação "ajuste" com nota de
 * acerto pendente.
 */
export async function consumePartsForOrder(input: ConsumePartsInput): Promise<void> {
  restorePersisted()
  const fromLocationId = locationForOrder(input.technicianId)
  for (const used of input.parts) {
    const quantity = Math.max(0, Math.floor(used.quantity))
    if (quantity <= 0) continue
    const part = (used.id ? safeFindPart(used.id) : undefined) ?? findPartByName(used.name)
    if (!part) {
      // Sem cadastro: registra o ajuste para conferência no almoxarifado.
      pushMovement({
        partId: `sem-cadastro-${used.name.toLowerCase().replace(/\s+/g, '-').slice(0, 40)}`,
        kind: 'ajuste',
        quantity,
        fromLocationId,
        orderId: input.orderId,
        author: input.author,
        note: `Peça "${used.name}" sem cadastro no estoque — acerto pendente`,
      })
      continue
    }
    const available = stockOf(part.id)[fromLocationId] ?? 0
    const consumed = Math.min(available, quantity)
    if (consumed > 0) {
      addStock(part.id, fromLocationId, -consumed)
      pushMovement({
        partId: part.id,
        kind: 'baixa-os',
        quantity: consumed,
        fromLocationId,
        orderId: input.orderId,
        author: input.author,
        note: 'Baixa automática pelo registro de peças da OS',
      })
    }
    if (consumed < quantity) {
      pushMovement({
        partId: part.id,
        kind: 'ajuste',
        quantity: quantity - consumed,
        fromLocationId,
        orderId: input.orderId,
        author: input.author,
        note: `Saldo insuficiente em ${locationById(fromLocationId)?.label ?? fromLocationId} — acerto pendente`,
      })
    }
    notifyLowStockIfNeeded(part, partView(part).totalStock)
  }
  persistInventory()
}

function safeFindPart(partId: string): Part | undefined {
  return inventoryStore.parts.find((item) => item.id === partId)
}

/* ------------------------------------------------------------------ */
/* Serviço                                                             */
/* ------------------------------------------------------------------ */

export const inventoryService = {
  /** Peças com saldos por local, recortadas por perfil. */
  async listParts(): Promise<PartView[]> {
    await simulateLatency()
    const context = currentAccessContext()
    requireInventoryAccess(context)
    restorePersisted()
    return cloneValue(inventoryStore.parts.map((part) => restrictView(partView(part), context)))
  },

  /** Locais de estoque (almoxarifado + veículos de técnicos ativos). */
  async listLocations(): Promise<StockLocation[]> {
    await simulateLatency()
    const context = currentAccessContext()
    requireInventoryAccess(context)
    return cloneValue(stockLocations())
  },

  /** Histórico de movimentações, mais recente primeiro (recorte por perfil). */
  async listMovements(): Promise<PartMovement[]> {
    await simulateLatency()
    const context = currentAccessContext()
    requireInventoryAccess(context)
    restorePersisted()
    let movements = [...inventoryStore.movements]
    if (context.profile === 'tecnico' && context.technicianId) {
      const myLocationId = vehicleLocationId(context.technicianId)
      movements = movements.filter(
        (movement) =>
          movement.fromLocationId === myLocationId || movement.toLocationId === myLocationId,
      )
    }
    return cloneValue(movements)
  },

  /** Cadastra uma peça (Gestor/Líder) com saldo inicial no almoxarifado. */
  async createPart(input: PartInput): Promise<PartView> {
    await simulateLatency()
    const context = currentAccessContext()
    requireInventoryWrite(context)
    restorePersisted()
    validatePartInput(input)
    const part: Part = {
      id: `peca-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      code: input.code.trim(),
      description: input.description.trim(),
      compatibleEquipment: input.compatibleEquipment.map((item) => item.trim()).filter(Boolean),
      cost: input.cost,
      reorderPoint: Math.floor(input.reorderPoint),
      createdAt: new Date().toISOString(),
    }
    inventoryStore.parts.push(part)
    stockOf(part.id)
    pushMovement({
      partId: part.id,
      kind: 'entrada',
      quantity: 0,
      toLocationId: WAREHOUSE_ID,
      author: context.userName,
      note: 'Cadastro da peça (sem saldo inicial)',
    })
    persistInventory()
    return cloneValue(partView(part))
  },

  /** Atualiza o cadastro de uma peça (Gestor/Líder); saldos não mudam aqui. */
  async updatePart(partId: string, input: PartInput): Promise<PartView> {
    await simulateLatency()
    const context = currentAccessContext()
    requireInventoryWrite(context)
    restorePersisted()
    const part = findPart(partId)
    validatePartInput(input, partId)
    part.code = input.code.trim()
    part.description = input.description.trim()
    part.compatibleEquipment = input.compatibleEquipment.map((item) => item.trim()).filter(Boolean)
    part.cost = input.cost
    part.reorderPoint = Math.floor(input.reorderPoint)
    persistInventory()
    return cloneValue(partView(part))
  },

  /** Remove uma peça do cadastro (Gestor/Líder); mantém o histórico. */
  async removePart(partId: string): Promise<void> {
    await simulateLatency()
    const context = currentAccessContext()
    requireInventoryWrite(context)
    restorePersisted()
    const part = findPart(partId)
    inventoryStore.parts = inventoryStore.parts.filter((item) => item.id !== partId)
    delete inventoryStore.stock[partId]
    pushMovement({
      partId,
      kind: 'ajuste',
      quantity: 0,
      author: context.userName,
      note: `Peça ${part.code} removida do cadastro`,
    })
    persistInventory()
  },

  /**
   * Transferência entre locais (Gestor/Líder): debita a origem, credita o
   * destino e registra a movimentação. Recusa quantidade maior que o saldo.
   */
  async transfer(input: {
    partId: string
    fromLocationId: string
    toLocationId: string
    quantity: number
  }): Promise<PartView> {
    await simulateLatency()
    const context = currentAccessContext()
    requireInventoryWrite(context)
    restorePersisted()
    const part = findPart(input.partId)
    if (input.fromLocationId === input.toLocationId) {
      throw new ValidationError('Origem e destino devem ser locais diferentes.')
    }
    const from = locationById(input.fromLocationId)
    const to = locationById(input.toLocationId)
    if (!from || !to) throw new ValidationError('Local de origem ou destino inexistente.')
    const quantity = Math.floor(input.quantity)
    if (!Number.isFinite(quantity) || quantity <= 0) {
      throw new ValidationError('Informe uma quantidade inteira maior que zero.')
    }
    const available = stockOf(part.id)[from.id] ?? 0
    if (available < quantity) {
      throw new ValidationError(
        `Saldo insuficiente em ${from.label}: ${available} unidade(s) disponível(is).`,
      )
    }
    addStock(part.id, from.id, -quantity)
    addStock(part.id, to.id, quantity)
    pushMovement({
      partId: part.id,
      kind: 'transferencia',
      quantity,
      fromLocationId: from.id,
      toLocationId: to.id,
      author: context.userName,
    })
    persistInventory()
    notifyLowStockIfNeeded(part, partView(part).totalStock)
    return cloneValue(partView(part))
  },
}
