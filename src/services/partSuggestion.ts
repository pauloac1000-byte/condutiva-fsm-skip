/**
 * Sugestão e reserva de peças ao agendar uma OS (sem banco — persistência
 * local no padrão do agendaService/inventoryService).
 *
 * MODELO DE RESERVA (documentado, escolha deliberada):
 * a reserva NÃO movimenta saldo — ela é um registro vinculado à OS, ao
 * técnico e à data do agendamento. O saldo "disponível no veículo" exibido
 * aqui é o saldo físico do veículo (inventoryStore) menos as reservas ainda
 * ativas feitas a partir desse veículo. A baixa física continua sendo a
 * existente (orderDeliverablesService.saveExecutionLog →
 * inventoryService.consumeForOrder), intocada. Assim:
 * - veículo com saldo ≥ quantidade sugerida → reserva "reservada" (a peça
 *   sai do próprio veículo do técnico no dia);
 * - veículo sem saldo suficiente → reserva "pendente-retirada" com a
 *   quantidade faltante, a retirada combinada no Almoxarifado Paulínia.
 * O agendamento NUNCA é bloqueado por falta de peça — o aviso fica na
 * reserva e no toast da confirmação.
 *
 * Nenhum fluxo cria compra ou pedido de compra: o alerta diário de reposição
 * (inventoryService.ensureDailyReorderAlerts) é somente alerta.
 *
 * Permissões (accessControl): sugestão e reserva são do Líder Técnico e do
 * Gestor. O Técnico não gerencia reservas.
 */
import { exampleData } from '@/data/exampleData'
import { PermissionDeniedError, currentAccessContext } from '@/services/accessControl'
import { ValidationError } from '@/services/clientService'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'
import { inventoryStore, restorePersisted } from '@/services/inventoryStore'
import { vehicleLocationId, WAREHOUSE_LABEL } from '@/services/inventoryService'

/** Store local das reservas (restaurado do localStorage na primeira leitura). */
const RESERVATIONS_STORAGE_KEY = 'condutiva-fsm-part-reservations'

/** A reserva saiu do saldo do próprio veículo ou ficou pendente de retirada. */
export type PartReservationStatus = 'reservada' | 'pendente-retirada'

/** Reserva de peça vinculada a uma OS agendada. */
export interface PartReservation {
  id: string
  orderId: string
  technicianId: string
  technicianName: string
  /** Data agendada da OS (AAAA-MM-DD). */
  date: string
  partId: string
  partCode: string
  partName: string
  quantity: number
  status: PartReservationStatus
  /** Quantidade que faltou no veículo (quando status é pendente-retirada). */
  missing?: number
  createdAt: string
  createdBy: string
}

/** Uma peça sugerida para levar na OS, com origem e saldo no veículo. */
export interface PartSuggestion {
  /** Id da peça no estoque (undefined quando o nome não tem cadastro). */
  partId?: string
  partCode?: string
  name: string
  /** Quantidade sugerida (1, ou média usada em OS anteriores). */
  quantity: number
  /** De onde veio a sugestão (catálogo, ativo, histórico). */
  sources: string[]
  /** Saldo disponível no veículo do técnico (saldo − reservas ativas dele). */
  vehicleStock?: number
  /** Quantidade que falta no veículo (> 0 quando não cobre a sugestão). */
  missing?: number
  /** false quando a peça sugerida não tem cadastro no estoque. */
  hasStockInfo: boolean
}

let reservations: PartReservation[] = []
let restored = false

function restoreReservations(): void {
  if (restored) return
  restored = true
  try {
    const raw = window.localStorage.getItem(RESERVATIONS_STORAGE_KEY)
    if (raw) reservations = (JSON.parse(raw) as PartReservation[]) ?? []
  } catch {
    // Sem persistência local disponível: reservas seguem só em memória.
  }
}

function persistReservations(): void {
  try {
    window.localStorage.setItem(RESERVATIONS_STORAGE_KEY, JSON.stringify(reservations))
  } catch {
    // Sem persistência local disponível.
  }
}

/* ------------------------------------------------------------------ */
/* Permissões                                                          */
/* ------------------------------------------------------------------ */

function requirePartsPlanningAccess(): void {
  const context = currentAccessContext()
  if (context.profile !== 'lider' && context.profile !== 'gestor') {
    throw new PermissionDeniedError(
      'Apenas o Líder Técnico e o Gestor veem sugestões e gerenciam reservas de peças.',
    )
  }
}

/* ------------------------------------------------------------------ */
/* Cálculo das sugestões                                               */
/* ------------------------------------------------------------------ */

/** Palavras significativas de um texto livre (para casar sintomas). */
const SYMPTOM_STOPWORDS = new Set([
  'para',
  'com',
  'uma',
  'não',
  'nos',
  'nas',
  'dos',
  'das',
  'que',
  'após',
  'durante',
  'estar',
  'ficou',
  'está',
  'sendo',
  'pelo',
  'pela',
  'onde',
  'mais',
  'menos',
  'todo',
  'toda',
  'todos',
  'todas',
  'aqui',
  'local',
])

function keywords(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9çãáâàéêíóôõúü]+/i)
    .filter((word) => word.length >= 4 && !SYMPTOM_STOPWORDS.has(word))
}

/** Mesmo sintoma: descrição igual ou ≥ 2 palavras significativas em comum. */
function sameSymptom(a: string, b: string): boolean {
  const textA = a.trim().toLowerCase()
  const textB = b.trim().toLowerCase()
  if (textA === textB && textA.length > 0) return true
  const wordsA = keywords(textA)
  const wordsB = keywords(textB)
  if (wordsA.length === 0 || wordsB.length === 0) return false
  const overlap = wordsA.filter((word) => wordsB.includes(word))
  return overlap.length >= 2
}

/** Encontra a peça do estoque por nome/código (mesmo casamento da baixa). */
function partForName(name: string) {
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

/** Saldo físico do veículo de um técnico (0 para parceiro, sem veículo). */
function vehicleStock(partId: string, technicianId: string): number {
  return inventoryStore.stock[partId]?.[vehicleLocationId(technicianId)] ?? 0
}

/** Saldo disponível = saldo físico − reservas ativas feitas deste veículo. */
function vehicleAvailable(partId: string, technicianId: string): number {
  restoreReservations()
  const reserved = reservations
    .filter(
      (item) =>
        item.partId === partId && item.technicianId === technicianId && item.status === 'reservada',
    )
    .reduce((sum, item) => sum + item.quantity, 0)
  return Math.max(0, vehicleStock(partId, technicianId) - reserved)
}

interface RawSuggestion {
  name: string
  quantity: number
  sources: string[]
  /** Vezes que a peça foi usada em OS anteriores do mesmo sintoma. */
  uses: number
}

function rawSuggestionsForOrder(orderId: string): RawSuggestion[] {
  restoreReservations()
  restorePersisted()
  const order = exampleData.orders.find((item) => item.id === orderId)
  if (!order) throw new ValidationError('Ordem de serviço não encontrada.')

  const asset = order.assetId
    ? exampleData.assets.find((item) => item.id === order.assetId)
    : undefined
  const assetType = asset?.type
  const assetModel = asset?.model

  const byName = new Map<string, RawSuggestion>()

  function addSuggestion(name: string, quantity: number, source: string, uses = 0): void {
    const clean = name.trim()
    if (!clean) return
    const key = clean.toLowerCase()
    const current = byName.get(key)
    if (current) {
      if (!current.sources.includes(source)) current.sources.push(source)
      if (uses > current.uses) current.uses = uses
      current.quantity = Math.max(current.quantity, quantity)
      return
    }
    byName.set(key, { name: clean, quantity, sources: [source], uses })
  }

  // 1. Peças típicas do catálogo para este tipo de serviço/ativo.
  const catalogItems = exampleData.serviceCatalog.filter((item) => !item.archived)
  for (const item of catalogItems) {
    const matchesOrderType =
      item.name.toLowerCase() === order.type.toLowerCase() ||
      (order.type.toLowerCase().startsWith('manutenção') &&
        item.name.toLowerCase().startsWith('manutenção'))
    const matchesAsset = assetType !== undefined && item.requiredSkill === assetType
    if (!matchesOrderType && !matchesAsset) continue
    const origin = matchesOrderType ? `Tipo de serviço "${item.name}"` : `Ativo ${assetType}`
    for (const part of item.typicalParts) addSuggestion(part, 1, origin)
  }

  // 2. Peças compatíveis com o modelo/tipo do ativo da OS.
  if (assetType || assetModel) {
    for (const part of inventoryStore.parts) {
      const compatible = part.compatibleEquipment.some(
        (item) => item === assetType || (assetModel !== undefined && item === assetModel),
      )
      if (compatible) {
        addSuggestion(part.description, 1, `Compatível com o ativo (${assetModel ?? assetType})`)
      }
    }
  }

  // 3. Peças efetivamente usadas em OS anteriores do mesmo sintoma.
  for (const other of exampleData.orders) {
    if (other.id === order.id) continue
    if (other.type !== order.type) continue
    if (!sameSymptom(order.description, other.description)) continue
    for (const used of other.partsUsed ?? []) {
      addSuggestion(
        used.name,
        Math.max(1, Math.round(used.quantity)),
        `Usada em OS anteriores do mesmo sintoma`,
        1,
      )
    }
  }

  return [...byName.values()]
}

/* ------------------------------------------------------------------ */
/* Serviço                                                             */
/* ------------------------------------------------------------------ */

export const partSuggestionService = {
  /**
   * Peças sugeridas para uma OS: catálogo (tipo de serviço) + compatíveis
   * com o modelo do ativo + histórico de OS do mesmo sintoma (ordenadas por
   * frequência de uso). Apenas Líder Técnico e Gestor.
   */
  async suggest(orderId: string): Promise<PartSuggestion[]> {
    await simulateLatency()
    requirePartsPlanningAccess()
    const order = exampleData.orders.find((item) => item.id === orderId)
    if (!order) throw new ValidationError('Ordem de serviço não encontrada.')
    const context = currentAccessContext()
    // Sugestão mostrada para o técnico escolhido na agenda (se houver).
    const technicianId = order.technicianId ?? ''

    const raw = rawSuggestionsForOrder(orderId)
    const suggestions: PartSuggestion[] = raw
      .map((item) => {
        const part = partForName(item.name)
        if (!part) {
          return {
            name: item.name,
            quantity: item.quantity,
            sources: cloneValue(item.sources),
            hasStockInfo: false,
          }
        }
        // Saldo mostrado é do técnico já atribuído à OS (ou 0 sem técnico).
        const available = technicianId
          ? vehicleAvailable(part.id, technicianId)
          : vehicleStock(part.id, technicianId)
        const missing = Math.max(0, item.quantity - available)
        return {
          partId: part.id,
          partCode: part.code,
          name: part.description,
          quantity: item.quantity,
          sources: cloneValue(item.sources),
          vehicleStock: available,
          ...(missing > 0 ? { missing } : {}),
          hasStockInfo: true,
        }
      })
      // Histórico real de uso primeiro; depois compatíveis com o ativo.
      .sort((a, b) => {
        const aUses =
          raw.find((item) => item.name.toLowerCase() === a.name.toLowerCase())?.uses ?? 0
        const bUses =
          raw.find((item) => item.name.toLowerCase() === b.name.toLowerCase())?.uses ?? 0
        if (aUses !== bUses) return bUses - aUses
        return a.name.localeCompare(b.name)
      })
    void context
    return cloneValue(suggestions)
  },

  /**
   * Reserva as peças sugeridas das OS agendadas (Líder/Gestor). Idempotente:
   * reagendar a mesma OS atualiza técnico/data/quantidade das reservas
   * existentes em vez de duplicar. Nunca lança por falta de saldo — cria a
   * reserva como "pendente-retirada" e devolve a lista para o toast.
   */
  async reserveForOrders(input: {
    orders: Array<{ orderId: string; technicianId: string }>
    date: string
    author: string
  }): Promise<PartReservation[]> {
    await simulateLatency()
    requirePartsPlanningAccess()
    restoreReservations()
    restorePersisted()

    const result: PartReservation[] = []
    for (const entry of input.orders) {
      const order = exampleData.orders.find((item) => item.id === entry.orderId)
      if (!order) continue
      const technician = exampleData.team.find((member) => member.id === entry.technicianId)
      const technicianName = technician?.name ?? entry.technicianId
      const raw = rawSuggestionsForOrder(entry.orderId)

      for (const item of raw) {
        const part = partForName(item.name)
        if (!part) continue // sem cadastro no estoque: nada a reservar
        const available = vehicleAvailable(part.id, entry.technicianId)
        const fromVehicle = Math.min(available, item.quantity)
        const missing = item.quantity - fromVehicle
        const status: PartReservationStatus = missing > 0 ? 'pendente-retirada' : 'reservada'

        const existing = reservations.find(
          (reservation) => reservation.orderId === entry.orderId && reservation.partId === part.id,
        )
        if (existing) {
          existing.technicianId = entry.technicianId
          existing.technicianName = technicianName
          existing.date = input.date
          existing.quantity = item.quantity
          existing.status = status
          if (missing > 0) existing.missing = missing
          else delete existing.missing
          result.push(existing)
          continue
        }
        const reservation: PartReservation = {
          id: `res-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          orderId: entry.orderId,
          technicianId: entry.technicianId,
          technicianName,
          date: input.date,
          partId: part.id,
          partCode: part.code,
          partName: part.description,
          quantity: item.quantity,
          status,
          ...(missing > 0 ? { missing } : {}),
          createdAt: new Date().toISOString(),
          createdBy: input.author,
        }
        reservations.push(reservation)
        result.push(reservation)
      }
    }
    persistReservations()
    return cloneValue(result)
  },

  /** Reservas gravadas (Líder/Gestor), mais recentes primeiro. */
  async listReservations(): Promise<PartReservation[]> {
    await simulateLatency()
    requirePartsPlanningAccess()
    restoreReservations()
    return cloneValue([...reservations].sort((a, b) => b.createdAt.localeCompare(a.createdAt)))
  },
}

/** Rótulo curto do destino da retirada pendente (usado nos avisos). */
export function pendingPickupLabel(): string {
  return WAREHOUSE_LABEL
}
