import { exampleData, type Client, type Plant, type ServiceType } from '@/data/exampleData'
import { currentAccessContext } from '@/services/accessControl'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'

export { SEGMENT_OPTIONS } from '@/data/exampleData'

export type { Client, Plant, ServiceType }

/** Dados do cliente aprovados no painel "Aprovar dados sugeridos" do autocomplete da OS. */
export interface SuggestedClientData {
  clientId: string
  clientName: string
  cnpj: string
  erpCode: string
  segment: string
  contact: string
  phone: string
  plantId?: string
  plantName?: string
  plantAddress?: string
  plantCity?: string
  plantState?: string
  accessHours?: string
  securityRequirements?: string
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ValidationError'
  }
}

export interface ClientInput {
  name: string
  cnpj: string
  erpCode: string
  segment: string
  city: string
  state: string
  contact: string
  phone: string
}

export interface PlantInput {
  clientId: string
  name: string
  address: string
  city: string
  state: string
  latitude?: number
  longitude?: number
  accessHours: string
  securityRequirements: string
  /** E-mail do responsável da planta (destinatário do aceite por e-mail). */
  contactEmail?: string
}

/**
 * Armazenamento em memória da rodada atual, semeado a partir do arquivo
 * central de dados (8 clientes de exemplo). Nada é persistido.
 */
let clientStore: Client[] | null = null
let plantStore: Plant[] | null = null

function readStore(): Client[] {
  if (!clientStore) clientStore = cloneValue(exampleData.clients)
  return clientStore
}

function readPlantStore(): Plant[] {
  if (!plantStore) plantStore = cloneValue(exampleData.plants)
  return plantStore
}

function nextId(prefix: string, items: Array<{ id: string }>) {
  const maxNumber = items.reduce((max, item) => {
    const numeric = Number(item.id.replace(/\D/g, ''))
    return Number.isFinite(numeric) && numeric > max ? numeric : max
  }, 0)
  return `${prefix}-${maxNumber + 1}`
}

/** Leitura do cadastro é liberada a todos os perfis; escrita só gestor/comercial. */
function requireWriteAccess(operation: string) {
  const context = currentAccessContext()
  if (context.profile !== 'gestor' && context.profile !== 'comercial') {
    throw new ValidationError(`Seu perfil não tem permissão para ${operation}. Fale com o gestor.`)
  }
  return context
}

export const clientService = {
  list(): Client[] {
    return cloneValue(readStore())
  },

  async listAsync(): Promise<Client[]> {
    await simulateLatency()
    return this.list()
  },

  findById(id: string): Client | undefined {
    return readStore().find((client) => client.id === id)
  },

  plantsByClient(clientId: string): Plant[] {
    return cloneValue(readPlantStore().filter((plant) => plant.clientId === clientId))
  },

  allPlants(): Plant[] {
    return cloneValue(readPlantStore())
  },

  async listPlants(): Promise<Plant[]> {
    await simulateLatency()
    return this.allPlants()
  },

  async create(input: ClientInput): Promise<Client> {
    await simulateLatency()
    requireWriteAccess('cadastrar clientes')

    const clients = readStore()
    const normalizedCnpj = input.cnpj.replace(/\D/g, '')
    if (normalizedCnpj.length !== 14) {
      throw new ValidationError('CNPJ deve ter 14 dígitos.')
    }
    if (clients.some((client) => client.cnpj.replace(/\D/g, '') === normalizedCnpj)) {
      throw new ValidationError('Já existe um cliente cadastrado com este CNPJ.')
    }

    const now = new Date().toISOString()
    const created: Client = {
      id: nextId('cli', clients),
      name: input.name.trim(),
      cnpj: input.cnpj.trim(),
      erpCode: input.erpCode.trim(),
      segment: input.segment as Client['segment'],
      city: input.city.trim(),
      state: input.state.trim().toUpperCase(),
      contact: input.contact.trim(),
      phone: input.phone.trim(),
      status: 'Ativo',
      createdAt: now.slice(0, 10),
    }
    clients.push(created)
    return cloneValue(created)
  },

  async createPlant(input: PlantInput): Promise<Plant> {
    await simulateLatency()
    requireWriteAccess('cadastrar plantas')

    const clients = readStore()
    const client = clients.find((item) => item.id === input.clientId)
    if (!client) {
      throw new ValidationError('Cliente não encontrado para vincular a planta.')
    }

    const plants = readPlantStore()
    if (
      plants.some(
        (plant) =>
          plant.clientId === input.clientId &&
          plant.name.trim().toLowerCase() === input.name.trim().toLowerCase(),
      )
    ) {
      throw new ValidationError('Este cliente já possui uma planta com este nome.')
    }

    const created: Plant = {
      id: nextId('plt', plants),
      clientId: input.clientId,
      name: input.name.trim(),
      address: input.address.trim(),
      city: input.city.trim(),
      state: input.state.trim().toUpperCase(),
      latitude: typeof input.latitude === 'number' ? input.latitude : undefined,
      longitude: typeof input.longitude === 'number' ? input.longitude : undefined,
      accessHours: input.accessHours.trim(),
      securityRequirements: input.securityRequirements.trim(),
      contactEmail: input.contactEmail?.trim() || undefined,
    }
    plants.push(created)
    return cloneValue(created)
  },

  /** Sugestões de cadastro (cliente + plantas) para o autocomplete da OS. */
  async suggestForOrder(term: string): Promise<
    Array<{
      clientId: string
      clientName: string
      cnpj: string
      erpCode: string
      segment: string
      contact: string
      phone: string
      plants: Array<{
        plantId: string
        plantName: string
        plantAddress: string
        plantCity: string
        plantState: string
        accessHours: string
        securityRequirements: string
      }>
    }>
  > {
    await simulateLatency()
    const normalized = term
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
    if (!normalized) return []

    const plants = readPlantStore()
    return cloneValue(
      readStore()
        .filter((client) =>
          [client.name, client.cnpj, client.erpCode]
            .join(' ')
            .toLowerCase()
            .normalize('NFD')
            .replace(/[\u0300-\u036f]/g, '')
            .includes(normalized),
        )
        .slice(0, 8)
        .map((client) => ({
          clientId: client.id,
          clientName: client.name,
          cnpj: client.cnpj,
          erpCode: client.erpCode,
          segment: client.segment,
          contact: client.contact,
          phone: client.phone,
          plants: plants
            .filter((plant) => plant.clientId === client.id)
            .map((plant) => ({
              plantId: plant.id,
              plantName: plant.name,
              plantAddress: plant.address,
              plantCity: plant.city,
              plantState: plant.state,
              accessHours: plant.accessHours,
              securityRequirements: plant.securityRequirements,
            })),
        })),
    )
  },
}
