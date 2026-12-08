/**
 * Persistência local e semente de dados do estoque (mesmo padrão do
 * agendaService): grava peças, saldos e movimentações no localStorage e as
 * restaura sobre a semente ao carregar.
 */
import { exampleData } from '@/data/exampleData'
import {
  inventoryStore,
  type Part,
  type PartMovement,
  type PartStock,
  type StoredInventory,
} from './inventoryTypes'

export * from './inventoryTypes'

const STORAGE_KEY = 'condutiva-fsm-inventory'

let restored = false

/** Id do membro da equipe ligado ao login simulado "tecnico". */
const DEMO_TECHNICIAN_PROFILE = 'tecnico'

/** Peças de exemplo (semente), com saldos iniciais por local. */
export function seedParts(): Array<{ part: Part; stock: PartStock }> {
  const now = new Date().toISOString()
  const technicianId =
    exampleData.team.find(
      (member) => member.active && member.loginProfile === DEMO_TECHNICIAN_PROFILE,
    )?.id ?? exampleData.team.find((member) => member.active)?.id
  const vehicleId = technicianId ? `veic-${technicianId}` : undefined
  return [
    {
      part: {
        id: 'peca-001',
        code: 'SG-CAB-3M',
        description: 'Cabo sensorizado 3 m para sonda de umidade',
        compatibleEquipment: ['Sensor de Umidade'],
        cost: 148.9,
        reorderPoint: 6,
        createdAt: now,
      },
      stock: { 'almox-paulinia': 12, ...(vehicleId ? { [vehicleId]: 3 } : {}) },
    },
    {
      part: {
        id: 'peca-002',
        code: 'CT-PLACA-V2',
        description: 'Placa de controle do secador (rev. 2)',
        compatibleEquipment: ['Controlador'],
        cost: 620,
        reorderPoint: 2,
        createdAt: now,
      },
      stock: { 'almox-paulinia': 4 },
    },
    {
      part: {
        id: 'peca-003',
        code: 'FILT-AR-100',
        description: 'Filtro de ar do painel elétrico',
        compatibleEquipment: ['Painel Elétrico'],
        cost: 39.5,
        reorderPoint: 10,
        createdAt: now,
      },
      stock: { 'almox-paulinia': 18, ...(vehicleId ? { [vehicleId]: 4 } : {}) },
    },
    {
      part: {
        id: 'peca-004',
        code: 'FON-24V-2A',
        description: 'Fonte 24 Vcc 2 A para supervisório',
        compatibleEquipment: ['Supervisório', 'Controlador'],
        cost: 215,
        reorderPoint: 3,
        createdAt: now,
      },
      stock: { 'almox-paulinia': 2 },
    },
    {
      part: {
        id: 'peca-005',
        code: 'CONE-M12',
        description: 'Conector M12 de 4 vias (cabo do sensor)',
        compatibleEquipment: ['Sensor de Umidade', 'Controlador'],
        cost: 27.8,
        reorderPoint: 15,
        createdAt: now,
      },
      stock: { 'almox-paulinia': 30, ...(vehicleId ? { [vehicleId]: 8 } : {}) },
    },
  ]
}

/** Movimentações de exemplo para o histórico inicial. */
function seedMovements(author: string): PartMovement[] {
  const movements: PartMovement[] = []
  for (const entry of seedParts()) {
    for (const [locationId, quantity] of Object.entries(entry.stock)) {
      if (quantity <= 0) continue
      movements.push({
        id: `mov-seed-${entry.part.id}-${locationId}`,
        partId: entry.part.id,
        kind: 'entrada',
        quantity,
        toLocationId: locationId,
        author,
        date: new Date().toISOString(),
        note: 'Saldo inicial de demonstração',
      })
    }
  }
  return movements
}

/** Restaura o estado do estoque (semente + localStorage), uma única vez. */
export function restorePersisted(): void {
  if (restored) return
  restored = true
  inventoryStore.parts = seedParts().map((entry) => entry.part)
  inventoryStore.stock = {}
  for (const entry of seedParts()) inventoryStore.stock[entry.part.id] = { ...entry.stock }
  inventoryStore.movements = seedMovements(exampleData.users.gestor.name)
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
