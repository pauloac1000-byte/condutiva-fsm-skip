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
/* Serviço                                                             */
/* ------------------------------------------------------------------ */

export const inventoryService = {
  /** Lista de peças com saldos por local, no recorte do perfil atual. */
  async listParts(): Promise<PartView[]> {
    await simulateLatency()
    restorePersisted()
    const context = currentAccessContext()
    requireInventoryAccess(context)
    return cloneValue(inventoryStore.parts.map(partView).map((view) => restrictView(view, context)))
  },

  /** Locais de estoque disponíveis no recorte do perfil atual. */
  async listLocations(): Promise<StockLocation[]> {
    await simulateLatency()
    restorePersisted()
    const context = currentAccessContext()
    requireInventoryAccess(context)
    if (context.profile === 'tecnico') {
      const mine = context.technicianId ? vehicleLocationId(context.technicianId) : undefined
      return cloneValue(stockLocations().filter((location) => location.id === mine))
    }
    return cloneValue(stockLocations())
  },

  /** Histórico de movimentações (mais recentes primeiro), no recorte do perfil. */
  async listMovements(): Promise<PartMovement[]> {
    await simulateLatency()
    restorePersisted()
    const context = currentAccessContext()
    requireInventoryAccess(context)
    let movements = cloneValue(inventoryStore.movements)
    if (context.profile === 'tecnico') {
      const myLocationId = context.technicianId
        ? vehicleLocationId(context.technicianId)
        : undefined
      movements = movements.filter(
        (movement) =>
          movement.fromLocationId === myLocationId || movement.toLocationId === myLocationId,
      )
    }
    return movements
  },

  /** Cria uma peça (gestor ou líder). Pode já nascer com saldo inicial. */
  async createPart(input: PartInput, initialStock?: PartStock): Promise<PartView> {
    await simulateLatency()
    restorePersisted()
    const context = currentAccessContext()
    requireInventoryWrite(context)
    validatePartInput(input)
    const part: Part = {
      ...cloneValue(input),
      code: input.code.trim(),
      description: input.description.trim(),
      compatibleEquipment: input.compatibleEquipment.map((item) => item.trim()).filter(Boolean),
      id: `peca-${String(inventoryStore.parts.length + 1).padStart(3, '0')}-${Date.now().toString(36)}`,
      createdAt: new Date().toISOString(),
    }
    inventoryStore.parts.push(part)
    for (const [locationId, quantity] of Object.entries(initialStock ?? {})) {
      if (!locationById(locationId)) {
        throw new ValidationError('Local de estoque desconhecido no saldo inicial.')
      }
      if (!Number.isFinite(quantity) || quantity < 0) {
        throw new ValidationError('Quantidade inicial inválida.')
      }
      if (quantity > 0) {
        addStock(part.id, locationId, quantity)
        pushMovement({
          partId: part.id,
          kind: 'entrada',
          quantity,
          toLocationId: locationId,
          author: context.userName,
        })
      }
    }
    notifyLowStockIfNeeded(part, partView(part).totalStock)
    persistInventory()
    return cloneValue(partView(part))
  },

  /** Edita uma peça (gestor ou líder). Saldos e histórico são preservados. */
  async updatePart(partId: string, input: PartInput): Promise<PartView> {
    await simulateLatency()
    restorePersisted()
    const context = currentAccessContext()
    requireInventoryWrite(context)
    const part = findPart(partId)
    validatePartInput(input, partId)
    part.code = input.code.trim()
    part.description = input.description.trim()
    part.compatibleEquipment = input.compatibleEquipment.map((item) => item.trim()).filter(Boolean)
    part.cost = input.cost
    part.reorderPoint = input.reorderPoint
    const view = partView(part)
    notifyLowStockIfNeeded(part, view.totalStock)
    persistInventory()
    return cloneValue(view)
  },

  /**
   * Transfere unidades entre dois locais (gestor ou líder). Valida saldo na
   * origem e registra a movimentação única (origem → destino).
   */
  async transfer(input: {
    partId: string
    fromLocationId: string
    toLocationId: string
    quantity: number
  }): Promise<PartView> {
    await simulateLatency()
    restorePersisted()
    const context = currentAccessContext()
    requireInventoryWrite(context)
    const part = findPart(input.partId)
    const from = locationById(input.fromLocationId)
    const to = locationById(input.toLocationId)
    if (!from || !to) throw new ValidationError('Local de estoque desconhecido.')
    if (from.id === to.id) {
      throw new ValidationError('A origem e o destino da transferência devem ser diferentes.')
    }
    if (!Number.isInteger(input.quantity) || input.quantity <= 0) {
      throw new ValidationError(
        'A quantidade transferida deve ser um número inteiro maior que zero.',
      )
    }
    const available = stockOf(part.id)[from.id] ?? 0
    if (input.quantity > available) {
      throw new ValidationError(
        `Saldo insuficiente em ${from.label}: disponível ${available} unidade(s).`,
      )
    }
    addStock(part.id, from.id, -input.quantity)
    addStock(part.id, to.id, input.quantity)
    pushMovement({
      partId: part.id,
      kind: 'transferencia',
      quantity: input.quantity,
      fromLocationId: from.id,
      toLocationId: to.id,
      author: context.userName,
    })
    const view = partView(part)
    notifyLowStockIfNeeded(part, view.totalStock)
    persistInventory()
    return cloneValue(view)
  },

  /**
   * Baixa automática de peças usadas numa OS (chamado por
   * orderDeliverablesService.saveExecutionLog — sem mudança na UI do técnico).
   * Cada peça registrada é casada com a peça do estoque pelo nome/código;
   * a baixa sai do veículo do técnico atribuído à OS (ou do almoxarifado
   * Paulínia quando a OS está sem técnico). Nunca lança: peça avulsa sem
   * cadastro ou saldo insuficiente não pode travar o registro da execução.
   */
  async consumeForOrder(
    orderId: string,
    technicianId: string | undefined,
    parts: Array<{ name: string; quantity: number }>,
    author: string,
  ): Promise<void> {
    await consumePartsForOrder({
      orderId,
      technicianId,
      parts,
      author,
    })
  },
}

/**
 * Baixa automática de peças usadas numa OS (chamada por
 * orderDeliverablesService.saveExecutionLog — nada muda na UI do técnico).
 * Cada peça registrada é casada com a peça do estoque pelo nome/código; a
 * baixa sai do veículo do técnico atribuído à OS (ou do almoxarifado Paulínia
 * quando a OS está sem técnico). Não lança: peça avulsa sem cadastro ou saldo
 * insuficiente não pode travar o registro da execução.
 */
export async function consumePartsForOrder(input: {
  orderId: string
  technicianId: string | undefined
  parts: Array<{ name: string; quantity: number }>
  author: string
}): Promise<void> {
  restorePersisted()
  const { orderId, technicianId, parts, author } = input
  if (!parts || parts.length === 0) return
  const locationId = locationForOrder(technicianId)
  for (const used of parts) {
    const quantity = Math.floor(used.quantity)
    if (!Number.isFinite(quantity) || quantity <= 0) continue
    const part = findPartByName(used.name)
    if (!part) continue // peça avulsa sem cadastro: nada a baixar
    const available = stockOf(part.id)[locationId] ?? 0
    const consumed = Math.min(available, quantity)
    if (consumed > 0) {
      addStock(part.id, locationId, -consumed)
      pushMovement({
        partId: part.id,
        kind: 'baixa-os',
        quantity: consumed,
        fromLocationId: locationId,
        orderId,
        author,
        ...(consumed < quantity ? { note: 'Saldo insuficiente no local — baixa parcial' } : {}),
      })
    }
    const missing = quantity - consumed
    if (missing > 0) {
      pushMovement({
        partId: part.id,
        kind: 'ajuste',
        quantity: missing,
        fromLocationId: locationId,
        orderId,
        author,
        note: 'Consumo na OS acima do saldo local — acerto pendente',
      })
    }
    notifyLowStockIfNeeded(part, partView(part).totalStock)
  }
  persistInventory()
}
