/**
 * Semente de dados do estoque usada apenas para importação inicial no banco
 * (rotina ensureInventorySeed, chamada ao abrir a tela de Estoque). As peças
 * de exemplo continuam as mesmas do módulo anterior, agora gravadas em
 * pecas/estoque_saldos/estoque_movimentacoes.
 */
import type { Part, PartStock } from './inventoryTypes'

export interface SeedEntry {
  part: Part
  stock: PartStock
}

/** Peças de exemplo (semente), com saldos iniciais por local. */
export function seedParts(): SeedEntry[] {
  const now = new Date().toISOString()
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
      stock: { 'almox-paulinia': 12 },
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
      stock: { 'almox-paulinia': 18 },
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
      stock: { 'almox-paulinia': 30 },
    },
  ]
}
