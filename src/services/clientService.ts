import type { Client, Plant, ServiceType } from '@/data/exampleData'
import { currentAccessContext } from '@/services/accessControl'
import { cloneValue } from '@/services/serviceUtils'
import { RemoteCollection, RemoteDataError } from '@/services/remoteStore'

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

/* ------------------------------------------------------------------ */
/* Coleções remotas (PocketBase) com cache local                       */
/* ------------------------------------------------------------------ */

type ClientRecord = {
  id: string
  nome: string
  cnpj?: string
  codigo_erp?: string
  segmento?: string
  cidade?: string
  estado?: string
  contato?: string
  telefone?: string
  status?: string
  created?: string
}

function clientFromRecord(record: ClientRecord): Client {
  return {
    id: record.id,
    name: record.nome ?? '',
    cnpj: record.cnpj ?? '',
    erpCode: record.codigo_erp ?? '',
    segment: (record.segmento ?? 'Agro') as Client['segment'],
    city: record.cidade ?? '',
    state: record.estado ?? '',
    contact: record.contato ?? '',
    phone: record.telefone ?? '',
    status: (record.status ?? 'Ativo') as Client['status'],
    createdAt: (record.created ?? new Date().toISOString()).slice(0, 10),
  }
}

function clientToRecord(client: Client): Record<string, unknown> {
  return {
    nome: client.name,
    cnpj: client.cnpj,
    codigo_erp: client.erpCode,
    segmento: client.segment,
    cidade: client.city,
    estado: client.state,
    contato: client.contact,
    telefone: client.phone,
    status: client.status,
  }
}

type PlantRecord = {
  id: string
  nome: string
  endereco?: string
  cidade?: string
  estado?: string
  latitude?: number
  longitude?: number
  horario_acesso?: string
  requisitos_seguranca?: string
  email_contato?: string
  cliente?: string
  expand?: { cliente?: ClientRecord }
  created?: string
}

function plantFromRecord(record: PlantRecord): Plant {
  return {
    id: record.id,
    clientId: record.cliente ?? record.expand?.cliente?.id ?? '',
    name: record.nome ?? '',
    address: record.endereco ?? '',
    city: record.cidade ?? '',
    state: record.estado ?? '',
    latitude: record.latitude,
    longitude: record.longitude,
    accessHours: record.horario_acesso ?? '',
    securityRequirements: record.requisitos_seguranca ?? '',
    contactEmail: record.email_contato || undefined,
  }
}

function plantToRecord(plant: Plant): Record<string, unknown> {
  return {
    nome: plant.name,
    endereco: plant.address,
    cidade: plant.city,
    estado: plant.state,
    latitude: plant.latitude,
    longitude: plant.longitude,
    horario_acesso: plant.accessHours,
    requisitos_seguranca: plant.securityRequirements,
    email_contato: plant.contactEmail ?? '',
    cliente: plant.clientId,
  }
}

const clientsRemote = new RemoteCollection<Client>(
  'clientes',
  clientFromRecord,
  clientToRecord,
  'condutiva-remote-clientes',
)

const plantsRemote = new RemoteCollection<Plant>(
  'plantas',
  plantFromRecord,
  plantToRecord,
  'condutiva-remote-plantas',
)

/** Leitura do cadastro é liberada a todos os perfis; escrita só gestor/comercial. */
function requireWriteAccess(operation: string) {
  const context = currentAccessContext()
  if (context.profile !== 'gestor' && context.profile !== 'comercial') {
    throw new ValidationError(`Seu perfil não tem permissão para ${operation}. Fale com o gestor.`)
  }
  return context
}

function validateClientInput(input: ClientInput, duplicate: boolean): void {
  const normalizedCnpj = input.cnpj.replace(/\D/g, '')
  if (normalizedCnpj.length !== 14) {
    throw new ValidationError('CNPJ deve ter 14 dígitos.')
  }
  if (duplicate) {
    throw new ValidationError('Já existe um cliente cadastrado com este CNPJ.')
  }
}

export const clientService = {
  /**
   * Carrega clientes e plantas do PocketBase (cache local serve quando
   * offline). Lança RemoteDataError quando nem o cache está disponível.
   */
  async load(): Promise<{ clients: Client[]; plants: Plant[] }> {
    await Promise.all([clientsRemote.ensureHydrated(), plantsRemote.ensureHydrated()])
    if (!clientsRemote.loaded && !plantsRemote.loaded) {
      throw new RemoteDataError(
        'Não foi possível carregar clientes e plantas. Verifique sua conexão e tente novamente.',
      )
    }
    return { clients: clientsRemote.peek(), plants: plantsRemote.peek() }
  },

  list(): Client[] {
    return clientsRemote.peek()
  },

  async listAsync(): Promise<Client[]> {
    await clientService.load()
    return clientService.list()
  },

  findById(id: string): Client | undefined {
    return clientsRemote.find((client) => client.id === id)
  },

  plantsByClient(clientId: string): Plant[] {
    return plantsRemote.filter((plant) => plant.clientId === clientId)
  },

  /** Planta pelo id do registro (vínculo `planta` da OS). */
  plantById(id: string): Plant | undefined {
    return plantsRemote.find((plant) => plant.id === id)
  },

  allPlants(): Plant[] {
    return plantsRemote.peek()
  },

  async listPlants(): Promise<Plant[]> {
    await clientService.load()
    return clientService.allPlants()
  },

  async create(input: ClientInput): Promise<Client> {
    requireWriteAccess('cadastrar clientes')
    await clientsRemote.ensureHydrated()
    validateClientInput(
      input,
      clientsRemote
        .peek()
        .some((client) => client.cnpj.replace(/\D/g, '') === input.cnpj.replace(/\D/g, '')),
    )

    const now = new Date().toISOString()
    const created: Client = {
      id: '',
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
    return clientsRemote.create(created)
  },

  async createPlant(input: PlantInput): Promise<Plant> {
    requireWriteAccess('cadastrar plantas')
    await clientsRemote.ensureHydrated()
    await plantsRemote.ensureHydrated()
    const client = clientsRemote.find((item) => item.id === input.clientId)
    if (!client) {
      throw new ValidationError('Cliente não encontrado para vincular a planta.')
    }
    if (
      plantsRemote
        .peek()
        .some(
          (plant) =>
            plant.clientId === input.clientId &&
            plant.name.trim().toLowerCase() === input.name.trim().toLowerCase(),
        )
    ) {
      throw new ValidationError('Este cliente já possui uma planta com este nome.')
    }

    const created: Plant = {
      id: '',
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
    return plantsRemote.create(created)
  },

  /** Assina mudanças nos cadastros (recarrega as telas sem trocar de rota). */
  onChange(listener: () => void): () => void {
    const offClients = clientsRemote.onChange(listener)
    const offPlants = plantsRemote.onChange(listener)
    return () => {
      offClients()
      offPlants()
    }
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
    await clientService.load()
    const normalized = term
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
    if (!normalized) return []

    const plants = plantsRemote.peek()
    return cloneValue(
      clientsRemote
        .peek()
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
