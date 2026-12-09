/** Locais de estoque: almoxarifado + veículos dos técnicos ativos. */
import { currentAccessContext, type AccessContext } from '@/services/accessControl'
import { teamService } from '@/services/teamService'
import type { Part, PartStock } from './inventoryTypes'

/** Local fixo do almoxarifado (id estável usado em saldos e movimentações). */
export const WAREHOUSE_ID = 'almox-paulinia'

/** Rótulo do almoxarifado exibido na interface. */
export const WAREHOUSE_LABEL = 'Almoxarifado Paulínia'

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

/**
 * Locais de estoque existentes: almoxarifado + veículo dos técnicos ativos
 * (dados agora lidos do cadastro de pessoas no PocketBase — cache local serve
 * quando o carregamento ainda não terminou ou quando o app está offline).
 */
export function stockLocations(): StockLocation[] {
  const locations: StockLocation[] = [
    { id: WAREHOUSE_ID, label: WAREHOUSE_LABEL, kind: 'almoxarifado' },
  ]
  let members: Array<{ id: string; name: string; type: string; active: boolean }> = []
  try {
    const context: AccessContext = currentAccessContext()
    members = context.profile === 'tecnico' ? [] : teamService.listLocal()
  } catch {
    members = teamService.listLocal()
  }
  for (const member of members) {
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

/** Soma o saldo total da peça em todos os locais conhecidos. */
export function totalStockOf(part: Part, stock: PartStock): number {
  return stockLocations().reduce((sum, location) => sum + (stock[location.id] ?? 0), 0)
}
