import { clientService, type Client, type Plant } from '@/services/clientService'
import { ordersRemote, type StoredOrder } from '@/services/orderRemote'

/**
 * Hidrata o nome do cliente e da planta da OS a partir dos vínculos reais do
 * banco (colunas de relação `cliente` e `planta` de ordens_servico). O mapeador
 * (orderRemote.mapOrderRecord) só lê nomes de `extras` — que fica vazio nas OS
 * gravadas direto no banco —, então aqui resolvemos os nomes pelos cadastros.
 *
 * Leitura de cadastro é liberada a todos os perfis; falha de rede não derruba a
 * listagem — o nome simplesmente fica vazio ("Cliente não informado" honesto).
 * Nunca inventa cliente: só preenche quando o vínculo existe E o cadastro tem o
 * registro correspondente.
 */

let inflight: Promise<void> | null = null
let hydrated = false

async function hydrateOnce(): Promise<void> {
  if (hydrated) return
  if (!inflight) {
    inflight = (async () => {
      // Ordena por número para a ordem estável (o cache remoto vem por -created).
      const orders = [...ordersRemote.peek()].sort((a, b) => a.id.localeCompare(b.id))
      if (orders.length === 0) {
        hydrated = true
        return
      }
      const clientIds = new Set(orders.map((order) => order.clientId).filter(Boolean))
      const plantIds = new Set(orders.map((order) => order.plantId).filter(Boolean))
      const needsClients = [...clientIds].some((id) => !clientService.findById(id))
      const needsPlants = [...plantIds].some((id) => !clientService.plantById(id))
      if (needsClients || needsPlants) {
        await clientService.load()
      }
      for (const order of orders) {
        if (!order.clientName && order.clientId) {
          order.clientName = clientService.findById(order.clientId)?.name
        }
        if (!order.plantName && order.plantId) {
          const plant = clientService.plantById(order.plantId)
          if (plant) {
            order.plantName = plant.name
            order.plantAddress = order.plantAddress || plant.address
          }
        }
        // Planta sem id na OS: única dedução honesta — a planta do próprio
        // cliente quando ele tem exatamente uma (nada é inventado).
        if (!order.plantName && !order.plantId && order.clientId) {
          const clientPlants = clientService.plantsByClient(order.clientId)
          if (clientPlants.length === 1) {
            order.plantName = clientPlants[0].name
            order.plantId = clientPlants[0].id
            order.plantAddress = order.plantAddress || clientPlants[0].address
          }
        }
      }
      hydrated = true
    })().finally(() => {
      inflight = null
    })
  }
  return inflight
}

/** Preenche clientName/plantName das OS carregadas (idempotente). */
export async function hydrateOrderClientData(): Promise<void> {
  await hydrateOnce()
}
