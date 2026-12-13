/**
 * Persistência local do estoque (mesmo padrão do agendaService): grava peças,
 * saldos e movimentações no localStorage e as restaura ao carregar. Não existe
 * mais semente de demonstração — uma instalação limpa começa com estoque vazio.
 */
import { inventoryStore, type StoredInventory } from './inventoryTypes'

export * from './inventoryTypes'

const STORAGE_KEY = 'condutiva-fsm-inventory'

let restored = false

/** Restaura o estado do estoque do localStorage, uma única vez. */
export function restorePersisted(): void {
  if (restored) return
  restored = true
  inventoryStore.parts = []
  inventoryStore.stock = {}
  inventoryStore.movements = []
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const parsed = JSON.parse(raw) as StoredInventory
    if (Array.isArray(parsed.parts)) inventoryStore.parts = parsed.parts
    if (parsed.stock && typeof parsed.stock === 'object') inventoryStore.stock = parsed.stock
    if (Array.isArray(parsed.movements)) inventoryStore.movements = parsed.movements
  } catch {
    // Sem persistência local disponível: o estoque segue só em memória.
  }
}

/** Grava o estado atual do estoque no localStorage. */
export function persistInventory(): void {
  try {
    window.localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        parts: inventoryStore.parts,
        stock: inventoryStore.stock,
        movements: inventoryStore.movements,
      }),
    )
  } catch {
    // Sem persistência local disponível.
  }
}
