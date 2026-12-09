import {
  PermissionDeniedError,
  currentAccessContext,
  type AccessContext,
} from '@/services/accessControl'
import { ValidationError } from '@/services/clientService'
import { cloneValue } from '@/services/serviceUtils'
import {
  inventoryStore,
  type Part,
  type PartInput,
  type PartMovement,
  type PartStock,
  type PartView,
} from './inventoryTypes'
import {
  WAREHOUSE_ID,
  vehicleLocationId,
  stockLocations,
  locationById,
  totalStockOf,
} from './inventoryLocations'
import {
  fetchPecas,
  fetchSaldos,
  fetchMovimentos,
  createPecaRecord,
  updatePecaRecord,
  deletePecaRecord,
  createMovimentoRecord,
  upsertSaldoRecord,
  deleteSaldosOfPeca,
  movimentoFromRecord,
  isPocketBaseId,
} from './inventoryRemote'
import { seedParts } from './inventorySeed'
import { registerDerivedAlert, removeDerivedAlert } from './alertsStore'

export type { Part, PartInput, PartMovement, PartStock, PartView }
export type { StoredInventory } from './inventoryTypes'
export { inventoryStore } from './inventoryTypes'
export {
  WAREHOUSE_ID,
  WAREHOUSE_LABEL,
  vehicleLocationId,
  vehicleLocationLabel,
  stockLocations,
  locationById,
} from './inventoryLocations'
export type { StockLocation } from './inventoryLocations'

let hydration: Promise<void> | null = null
let hydrated = false
let hydrateError: unknown = null

/** Busca peças, saldos e movimentações do banco e monta o espelho local. */
async function hydrate(): Promise<void> {
  const [parts, saldos, movimentos] = await Promise.all([
    fetchPecas(),
    fetchSaldos(),
    fetchMovimentos(),
  ])
  const stock: Record<string, PartStock> = {}
  for (const saldo of saldos) {
    if (!saldo.peca || !saldo.local) continue
    const map = (stock[saldo.peca] ??= {})
    map[saldo.local] = (map[saldo.local] ?? 0) + (saldo.quantidade ?? 0)
  }
  inventoryStore.parts = parts
  inventoryStore.stock = stock
  inventoryStore.movements = movimentos
    .filter((movimento) => movimento.peca && movimento.peca.trim() !== '')
    .map(movimentoFromRecord)
  hydrated = true
}

/** Garante o espelho carregado; memoriza erro de rede para a tela exibir. */
export async function ensureInventoryLoaded(): Promise<void> {
  if (hydrated) return
  if (!hydration) {
    hydration = hydrate()
      .then(() => {
        hydrateError = null
      })
      .catch((error: unknown) => {
        hydrateError = error
        hydration = null
        throw error
      })
  }
  await hydration
}

/** Verdadeiro quando a última tentativa de carregar o estoque falhou por rede. */
export function inventoryLoadError(): unknown {
  return hydrateError
}

/** Limpa o erro memorizado (nova tentativa do usuário). */
export function clearInventoryLoadError(): void {
  hydrateError = null
}

/** Verdadeiro quando já houve pelo menos uma leitura bem-sucedida do banco. */
export function inventoryReady(): boolean {
  return hydrated
}

/**
 * Importa a semente de peças de exemplo no banco quando a coleção está vazia
 * (idempotente: um segundo carregamento não duplica — código único).
 */
export async function ensureInventorySeed(): Promise<void> {
  await ensureInventoryLoaded()
  if (inventoryStore.parts.length > 0) return
  for (const entry of seedParts()) {
    const created = await createPecaRecord({
      ...entry.part,
      id: '',
      code: entry.part.code,
    })
    for (const [local, quantidade] of Object.entries(entry.stock)) {
      await upsertSaldoRecord(created.id, local, quantidade)
      await createMovimentoRecord(
        {
          id: '',
          partId: created.id,
          kind: 'entrada',
          quantity: quantidade,
          toLocationId: local,
          author: 'Semente',
          date: new Date().toISOString(),
          note: 'Saldo inicial de demonstração',
        },
        created.id,
      )
    }
  }
  hydration = null
  hydrated = false
  await ensureInventoryLoaded()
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
 * Registra o alerta de ponto de reposição no espelho local de alertas
 * derivados (não persiste em exampleData; id estável por peça — não duplica).
 */
function notifyLowStockIfNeeded(part: Part, total: number): void {
  if (part.reorderPoint <= 0) return
  if (total >= part.reorderPoint) return
  const alertId = `alerta-estoque-${part.id}`
  registerDerivedAlert({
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

/** Referência de peça para a coleção movimentações (id real ou vazio). */
function pecaRefOf(partId: string): string | undefined {
  return isPocketBaseId(partId) ? partId : undefined
}

async function pushMovement(movement: Omit<PartMovement, 'id' | 'date'>): Promise<void> {
  const full: PartMovement = {
    ...movement,
    id: `mov-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    date: new Date().toISOString(),
  }
  inventoryStore.movements.unshift(full)
  await createMovimentoRecord(full, pecaRefOf(full.partId))
}

function partView(part: Part): PartView {
  const stock = cloneValue(stockOf(part.id))
  const total = totalStockOf(part, stock)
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
  await ensureInventoryLoaded()
  const fromLocationId = input.technicianId ? vehicleLocationId(input.technicianId) : WAREHOUSE_ID
  for (const used of input.parts) {
    const quantity = Math.max(0, Math.floor(used.quantity))
    if (quantity <= 0) continue
    const part = (used.id ? safeFindPart(used.id) : undefined) ?? findPartByName(used.name)
    if (!part) {
      // Sem cadastro: registra o ajuste para conferência no almoxarifado.
      await pushMovement({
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
      await pushMovement({
        partId: part.id,
        kind: 'baixa-os',
        quantity: consumed,
        fromLocationId,
        orderId: input.orderId,
        author: input.author,
        note: 'Baixa automática pelo registro de peças da OS',
      })
      await upsertSaldoRecord(part.id, fromLocationId, stockOf(part.id)[fromLocationId] ?? 0)
    }
    if (consumed < quantity) {
      await pushMovement({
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
    await ensureInventoryLoaded()
    const context = currentAccessContext()
    requireInventoryAccess(context)
    return cloneValue(inventoryStore.parts.map((part) => restrictView(partView(part), context)))
  },

  /** Locais de estoque (almoxarifado + veículos de técnicos ativos). */
  async listLocations(): Promise<StockLocation[]> {
    const context = currentAccessContext()
    requireInventoryAccess(context)
    return cloneValue(stockLocations())
  },

  /** Histórico de movimentações, mais recente primeiro (recorte por perfil). */
  async listMovements(): Promise<PartMovement[]> {
    await ensureInventoryLoaded()
    const context = currentAccessContext()
    requireInventoryAccess(context)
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
    const context = currentAccessContext()
    requireInventoryWrite(context)
    await ensureInventoryLoaded()
    validatePartInput(input)
    const created = await createPecaRecord({
      id: '',
      code: input.code.trim(),
      description: input.description.trim(),
      compatibleEquipment: input.compatibleEquipment.map((item) => item.trim()).filter(Boolean),
      cost: input.cost,
      reorderPoint: Math.floor(input.reorderPoint),
      createdAt: new Date().toISOString(),
    })
    const part = { ...created, id: created.id }
    inventoryStore.parts.push(part)
    inventoryStore.stock[part.id] = {}
    await pushMovement({
      partId: part.id,
      kind: 'entrada',
      quantity: 0,
      toLocationId: WAREHOUSE_ID,
      author: context.userName,
      note: 'Cadastro da peça (sem saldo inicial)',
    })
    return cloneValue(partView(part))
  },

  /** Atualiza o cadastro de uma peça (Gestor/Líder); saldos não mudam aqui. */
  async updatePart(partId: string, input: PartInput): Promise<PartView> {
    const context = currentAccessContext()
    requireInventoryWrite(context)
    await ensureInventoryLoaded()
    const part = findPart(partId)
    validatePartInput(input, partId)
    const updated: Part = {
      ...part,
      code: input.code.trim(),
      description: input.description.trim(),
      compatibleEquipment: input.compatibleEquipment.map((item) => item.trim()).filter(Boolean),
      cost: input.cost,
      reorderPoint: Math.floor(input.reorderPoint),
    }
    await updatePecaRecord(partId, updated)
    inventoryStore.parts = inventoryStore.parts.map((item) => (item.id === partId ? updated : item))
    return cloneValue(partView(updated))
  },

  /** Remove uma peça do cadastro (Gestor/Líder); mantém o histórico. */
  async removePart(partId: string): Promise<void> {
    const context = currentAccessContext()
    requireInventoryWrite(context)
    await ensureInventoryLoaded()
    const part = findPart(partId)
    await deletePecaRecord(partId)
    await deleteSaldosOfPeca(partId)
    inventoryStore.parts = inventoryStore.parts.filter((item) => item.id !== partId)
    delete inventoryStore.stock[partId]
    await pushMovement({
      partId,
      kind: 'ajuste',
      quantity: 0,
      author: context.userName,
      note: `Peça ${part.code} removida do cadastro`,
    })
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
    const context = currentAccessContext()
    requireInventoryWrite(context)
    await ensureInventoryLoaded()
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
    await pushMovement({
      partId: part.id,
      kind: 'transferencia',
      quantity,
      fromLocationId: from.id,
      toLocationId: to.id,
      author: context.userName,
    })
    await upsertSaldoRecord(part.id, from.id, stockOf(part.id)[from.id] ?? 0)
    await upsertSaldoRecord(part.id, to.id, stockOf(part.id)[to.id] ?? 0)
    notifyLowStockIfNeeded(part, partView(part).totalStock)
    return cloneValue(partView(part))
  },
}
