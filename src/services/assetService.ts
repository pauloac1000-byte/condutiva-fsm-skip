import {
  currentAccessContext,
  PermissionDeniedError,
  stripFinancial,
  type AccessContext,
} from './accessControl'
import { cloneValue, simulateLatency } from './serviceUtils'
import {
  ASSET_TYPE_OPTIONS,
  exampleData,
  type Asset,
  type AssetType,
  type ProfileRole,
  type ServiceOrder,
  type ServiceType,
} from '../data/exampleData'

export { ASSET_TYPE_OPTIONS }
export type { Asset, AssetType }

/** Dados de entrada do formulário de ativo. */
export interface AssetInput {
  plantId: string
  type: AssetType
  model: string
  serialNumber: string
  installedAt: string
  warrantyUntil?: string
  programVersion?: string
  /** Obrigatório para sensor de umidade: onde está instalado. */
  installationPoint?: string
  /** Obrigatório para sensor de umidade: controlador ao qual está ligado. */
  controllerId?: string
  notes?: string
}

/** Ativo enriquecido com cliente e planta, para a listagem. */
export interface AssetView extends Asset {
  clientName: string
  plantName: string
  clientState: string
  /** Nome legível do controlador ligado (sensores); indefinido quando não há. */
  controllerName?: string
}

/** Item da linha do tempo de um ativo: uma ordem de serviço feita nele. */
export interface AssetOrderItem {
  id: string
  type: ServiceType
  status: ServiceOrder['status']
  priority: ServiceOrder['priority']
  openedAt: string
  scheduledAt?: string
  deadline: string
  concludedAt?: string
  location: string
  description: string
  /** Nome do técnico responsável, quando houver. */
  technicianName?: string
  /** Valor financeiro; indefinido quando o perfil não tem acesso financeiro. */
  value?: number
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ValidationError'
  }
}

/** Armazenamento em memória, semeado dos dados de exemplo. */
const store: { assets: Asset[] } = {
  assets: cloneValue(exampleData.assets),
}

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

const isValidDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T12:00:00`).getTime())

const plantById = (plantId: string) => exampleData.plants.find((p) => p.id === plantId)

/** Perfis com visão completa de ativos (mesma matriz de outros módulos). */
const FULL_VIEW_PROFILES: ProfileRole[] = ['gestor', 'lider', 'comercial']

/** Perfis que podem cadastrar/editar ativos. */
const ASSET_WRITE_PROFILES: ProfileRole[] = ['gestor', 'lider']

/**
 * Visibilidade por perfil: gestor, lider e comercial veem todos os ativos;
 * tecnico e parceiro veem apenas ativos de plantas/clientes com ordem
 * atribuída a eles (mesmo padrão de otherService/orderService).
 */
function filterByAccess(assets: AssetView[], context: AccessContext): AssetView[] {
  if (FULL_VIEW_PROFILES.includes(context.profile)) return assets
  const technicianId = context.technicianId
  if (!technicianId) return []
  const assignedOrders = exampleData.orders.filter((o) => o.technicianId === technicianId)
  const plantIds = new Set(assignedOrders.map((o) => o.plantId).filter(Boolean) as string[])
  const clientIds = new Set(assignedOrders.map((o) => o.clientId).filter(Boolean))
  return assets.filter((asset) => {
    const plant = plantById(asset.plantId)
    if (!plant) return false
    return plantIds.has(asset.plantId) || clientIds.has(plant.clientId)
  })
}

function enrich(asset: Asset): AssetView {
  const plant = plantById(asset.plantId)
  const client = plant ? exampleData.clients.find((c) => c.id === plant.clientId) : undefined
  const controller = asset.controllerId
    ? store.assets.find((a) => a.id === asset.controllerId)
    : undefined
  return {
    ...cloneValue(asset),
    clientName: client?.name ?? 'Cliente não encontrado',
    plantName: plant?.name ?? 'Planta não encontrada',
    clientState: plant?.state ?? '',
    controllerName: controller ? `${controller.model} (${controller.serialNumber})` : undefined,
  }
}

function validate(input: AssetInput, idToIgnore?: string): void {
  const required: Array<[keyof AssetInput, string]> = [
    ['plantId', 'Planta é obrigatória.'],
    ['type', 'Tipo do ativo é obrigatório.'],
    ['model', 'Modelo é obrigatório.'],
    ['serialNumber', 'Número de série é obrigatório.'],
    ['installedAt', 'Data de instalação é obrigatória.'],
  ]
  for (const [field, message] of required) {
    if (!String(input[field] ?? '').trim()) throw new ValidationError(message)
  }
  if (!isValidDate(input.installedAt)) {
    throw new ValidationError('Data de instalação inválida.')
  }
  if (input.warrantyUntil && !isValidDate(input.warrantyUntil)) {
    throw new ValidationError('Fim de garantia inválido.')
  }
  if (!plantById(input.plantId)) throw new ValidationError('Planta não encontrada.')
  const serialTaken = store.assets.some(
    (a) =>
      a.id !== idToIgnore && normalize(a.serialNumber) === normalize(input.serialNumber.trim()),
  )
  if (serialTaken) {
    throw new ValidationError('Já existe um ativo com este número de série.')
  }
  if (input.type === 'Sensor de Umidade') {
    if (!String(input.installationPoint ?? '').trim()) {
      throw new ValidationError('Ponto de instalação é obrigatório para sensor de umidade.')
    }
    if (!input.controllerId) {
      throw new ValidationError('Ligação ao controlador é obrigatória para sensor de umidade.')
    }
    const controller = store.assets.find((a) => a.id === input.controllerId)
    if (!controller) throw new ValidationError('Controlador não encontrado.')
    if (controller.type !== 'Controlador') {
      throw new ValidationError('O ativo selecionado não é um controlador.')
    }
    if (controller.plantId !== input.plantId) {
      throw new ValidationError('O controlador deve pertencer à mesma planta do sensor.')
    }
    if (controller.id === idToIgnore) {
      throw new ValidationError('O sensor não pode estar ligado a si mesmo.')
    }
  } else {
    delete input.installationPoint
    delete input.controllerId
  }
}

/** Linha do tempo de um ativo: todas as ordens de serviço feitas nele. */
function buildTimeline(assetId: string, context: AccessContext): AssetOrderItem[] {
  const technicianById = new Map(exampleData.technicians.map((t) => [t.id, t]))
  const canSeeValue = context.access.financial
  return exampleData.orders
    .filter((o) => o.assetId === assetId)
    .sort((a, b) => a.openedAt.localeCompare(b.openedAt))
    .map((o) =>
      stripFinancial(
        {
          id: o.id,
          type: o.type,
          status: o.status,
          priority: o.priority,
          openedAt: o.openedAt,
          scheduledAt: o.scheduledAt,
          deadline: o.deadline,
          concludedAt: o.concludedAt,
          location: o.location,
          description: o.description,
          technicianName: o.technicianId ? technicianById.get(o.technicianId)?.name : undefined,
          value: o.value,
        },
        context,
      ),
    )
}

export const assetService = {
  /** Lista de ativos visíveis para o perfil atual. */
  async list(): Promise<AssetView[]> {
    await simulateLatency()
    const context = currentAccessContext()
    const all = store.assets.map(enrich)
    return cloneValue(filterByAccess(all, context))
  },

  /** Busca um ativo visível para o perfil atual. */
  async get(id: string): Promise<AssetView> {
    await simulateLatency()
    const context = currentAccessContext()
    const asset = store.assets.find((a) => a.id === id)
    if (!asset) throw new ValidationError('Ativo não encontrado.')
    const visible = filterByAccess([enrich(asset)], context)
    if (visible.length === 0) {
      throw new PermissionDeniedError('Você não tem permissão para ver este ativo.')
    }
    return cloneValue(visible[0])
  },

  /**
   * Busca síncrona para o diálogo de Nova OS (modalidade Garantia):
   * ativos da planta aprovada, ou de todo o cliente quando não há planta.
   * A abertura de OS é restrita a gestor/comercial (visão completa).
   */
  listForClientSync(filter: { plantId?: string; clientId?: string }): Asset[] {
    const result = store.assets.filter((asset) => {
      if (filter.plantId) return asset.plantId === filter.plantId
      if (filter.clientId) return plantById(asset.plantId)?.clientId === filter.clientId
      return true
    })
    return cloneValue(result)
  },

  /** Lista de controladores da mesma planta, para ligar sensores. */
  async listControllers(plantId: string, excludeId?: string): Promise<AssetView[]> {
    await simulateLatency()
    const context = currentAccessContext()
    const all = store.assets
      .filter((a) => a.type === 'Controlador' && a.plantId === plantId && a.id !== excludeId)
      .map(enrich)
    return cloneValue(filterByAccess(all, context))
  },

  /** Cria um ativo (gestor ou lider técnico). */
  async create(input: AssetInput): Promise<AssetView> {
    await simulateLatency()
    const context = currentAccessContext()
    if (!ASSET_WRITE_PROFILES.includes(context.profile)) {
      throw new PermissionDeniedError('Seu perfil não tem permissão para criar ativos.')
    }
    const clean: AssetInput = cloneValue(input)
    validate(clean)
    const asset: Asset = {
      ...clean,
      id: `ast-${String(store.assets.length + 1).padStart(3, '0')}`,
      createdAt: new Date().toISOString(),
    }
    store.assets.push(asset)
    return enrich(asset)
  },

  /** Atualiza um ativo (gestor ou lider técnico). */
  async update(id: string, input: AssetInput): Promise<AssetView> {
    await simulateLatency()
    const context = currentAccessContext()
    if (!ASSET_WRITE_PROFILES.includes(context.profile)) {
      throw new PermissionDeniedError('Seu perfil não tem permissão para editar ativos.')
    }
    const asset = store.assets.find((a) => a.id === id)
    if (!asset) throw new ValidationError('Ativo não encontrado.')
    const clean: AssetInput = cloneValue(input)
    validate(clean, id)
    Object.assign(asset, clean)
    // O tipo pode ter mudado para não-sensor: limpa campos exclusivos de sensor.
    if (asset.type !== 'Sensor de Umidade') {
      delete asset.installationPoint
      delete asset.controllerId
    }
    return enrich(asset)
  },

  /** Linha do tempo do ativo: ordens de serviço, em ordem cronológica. */
  async getTimeline(id: string): Promise<AssetOrderItem[]> {
    await simulateLatency()
    const context = currentAccessContext()
    return cloneValue(buildTimeline(id, context))
  },
}
