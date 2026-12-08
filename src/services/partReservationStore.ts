/**
 * Store ÚNICO das reservas de peças por OS (reparo v0.0.58): antes havia dois
 * módulos escrevendo a MESMA chave de localStorage em formatos incompatíveis
 * (array puro vs { reservations: [...] }). Este módulo é o único caminho de
 * leitura/escrita da chave, no formato de registro por peça:
 *   condutiva-fsm-part-reservations → PartReservation[]
 * consumido por partSuggestion (sugestão/reserva ao agendar) e por
 * inventoryService.reservePartsForOrder (débito direto do veículo).
 */

/** A reserva saiu do saldo do próprio veículo ou ficou pendente de retirada. */
export type PartReservationStatus = 'reservada' | 'pendente-retirada'

/** Reserva de peça vinculada a uma OS agendada (formato canônico único). */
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

export const PART_RESERVATIONS_STORAGE_KEY = 'condutiva-fsm-part-reservations'

/** Lê as reservas persistidas (array vazio quando não há nada ou falha). */
export function loadReservations(): PartReservation[] {
  try {
    const raw = window.localStorage.getItem(PART_RESERVATIONS_STORAGE_KEY)
    if (!raw) return []
    const parsed = JSON.parse(raw)
    if (Array.isArray(parsed)) return parsed as PartReservation[]
    if (parsed && Array.isArray((parsed as { reservations?: unknown }).reservations)) {
      // Compatibilidade com o formato intermediário { reservations: [...] }.
      return (parsed as { reservations: PartReservation[] }).reservations
    }
    return []
  } catch {
    return []
  }
}

/** Grava as reservas (silencioso quando o armazenamento local não está disponível). */
export function saveReservations(reservations: PartReservation[]): void {
  try {
    window.localStorage.setItem(PART_RESERVATIONS_STORAGE_KEY, JSON.stringify(reservations))
  } catch {
    // Sem persistência local disponível.
  }
}
