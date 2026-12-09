/** Store em memória do estoque (peças, saldos e movimentações). */
export interface Part {
  id: string
  /** Código interno da peça (ex.: SG-0421), único. */
  code: string
  description: string
  /** Tipos de equipamento compatíveis (tipos de ativo Condutiva). */
  compatibleEquipment: string[]
  /** Custo unitário em R$. */
  cost: number
  /** Ponto de reposição: saldo total abaixo disso gera alerta. */
  reorderPoint: number
  createdAt: string
  /** Id do registro no PocketBase, quando a peça já está no banco. */
  pbId?: string
}

/** Dados de entrada do formulário de peça. */
export interface PartInput {
  code: string
  description: string
  compatibleEquipment: string[]
  cost: number
  reorderPoint: number
}

/** Saldos por local de uma peça (localId → quantidade). */
export type PartStock = Record<string, number>

/** Uma movimentação do histórico do estoque. */
export interface PartMovement {
  id: string
  partId: string
  /** 'entrada' | 'transferencia' | 'baixa-os' | 'ajuste' */
  kind: 'entrada' | 'transferencia' | 'baixa-os' | 'ajuste'
  /** Quantidade movimentada (sempre positiva). */
  quantity: number
  /** Local de origem (undefined para entrada). */
  fromLocationId?: string
  /** Local de destino (undefined para baixa por OS). */
  toLocationId?: string
  /** Nº da OS quando a baixa veio do registro de peças da execução. */
  orderId?: string
  author: string
  date: string
  /** Observação opcional (ex.: motivo do ajuste). */
  note?: string
}

/** Peça pronta para a tabela: com saldos por local e total. */
export interface PartView extends Part {
  stock: PartStock
  totalStock: number
  /** Saldo total abaixo do ponto de reposição. */
  low: boolean
}

/** Estado persistido do estoque (espelho local de leitura). */
export interface StoredInventory {
  parts: Part[]
  /** Saldo por peça × local (localId → quantidade). */
  stock: Record<string, PartStock>
  movements: PartMovement[]
}

export const inventoryStore: StoredInventory = { parts: [], stock: {}, movements: [] }
