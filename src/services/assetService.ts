import {
  currentAccessContext,
  PermissionDeniedError,
  stripFinancial,
  type AccessContext,
} from './accessControl'
import { cloneValue } from './serviceUtils'
import { RemoteCollection, RemoteDataError } from './remoteStore'
import { clientService } from './clientService'
import {
  ASSET_TYPE_OPTIONS,
  type Asset,
  type AssetType,
  type ProfileRole,
  type ServiceOrder,
  type ServiceType,
} from '@/services/domainTypes'
import { orderService } from './orderService'
import { teamService } from './teamService'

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

type AssetRecord = {
  id: string
  tipo?: string
  modelo?: string
  numero_serie?: string
  instalado_em?: string
  garantia_ate?: string
  ponto_instalacao?: string
  versao_programa?: string
  observacoes?: string
  planta?: string
  controlador?: string
}

function assetFromRecord(record: AssetRecord): Asset {
  return {
    id: record.id,
    plantId: record.planta ?? '',
    type: (record.tipo ?? 'Outro') as AssetType,
    model: record.modelo ?? '',
    serialNumber: record.numero_serie ?? '',
    installedAt: (record.instalado_em ?? '').slice(0, 10),
    warrantyUntil: record.garantia_ate ? record.garantia_ate.slice(0, 10) : undefined,
    installationPoint: record.ponto_instalacao || undefined,
    controllerId: record.controlador || undefined,
    programVersion: record.versao_programa || undefined,
    notes: record.observacoes || undefined,
    createdAt: record.id ? record.id : record.id,
  } as Asset
}

function assetToRecord(asset: Asset): Record<string, unknown> {
  const record: Record<string, unknown> = {
    tipo: asset.type,
    modelo: asset.model,
    numero_serie: asset.serialNumber,
    instalado_em: asset.installedAt,
    garantia_ate: asset.warrantyUntil ?? '',
    ponto_instalacao: asset.installationPoint ?? '',
    versao_programa: asset.programVersion ?? '',
    observacoes: asset.notes ?? '',
    planta: asset.plantId,
    controlador: asset.controllerId ?? '',
  }
  return record
}

const assetsRemote = new RemoteCollection<Asset>(
  'ativos',
  assetFromRecord,
  assetToRecord,
  'condutiva-remote-ativos',
)

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

const isValidDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T12:00:00`).getTime())

/** Perfis com visão completa de ativos (mesma matriz de outros módulos). */
const FULL_VIEW_PROFILES: ProfileRole[] = ['gestor', 'lider', 'comercial']

/** Perfis que podem cadastrar/editar ativos. */
const ASSET_WRITE_PROFILES: ProfileRole[] = ['gestor', 'lider']

async function ordersForAccessAndTimeline(): Promise<ServiceOrder[]> {
  // OS vêm do banco (coleção ordens_servico) via orderService.
  return orderService.list()
}

/** Nome do técnico responsável, buscado no banco via teamService. */
async function technicianNames(): Promise<Map<string, string>> {
  try {
    const members = await teamService.list()
    return new Map(members.map((m) => [m.id, m.name]))
  } catch {
    return new Map()
  }
}

/**
 * Visibilidade por perfil: gestor, lider e comercial veem todos os ativos;
 * tecnico e parceiro veem apenas ativos de plantas/clientes com ordem
 * atribuída a eles (mesmo padrão de otherService/orderService).
 */
async function filterByAccess(assets: AssetView[], context: AccessContext): Promise<AssetView[]> {
  if (FULL_VIEW_PROFILES.includes(context.profile)) return assets
  const technicianId = context.technicianId
  if (!technicianId) return []
  const orders = await ordersForAccessAndTimeline()
  const assignedOrders = orders.filter((o) => o.technicianId === technicianId)
  const plantIds = new Set(assignedOrders.map((o) => o.plantId).filter(Boolean) as string[])
  const plants = clientService.allPlants()
  const clientIds = new Set(
    assignedOrders
      .map((o) => plants.find((p) => p.id === o.plantId)?.clientId)
      .filter(Boolean) as string[],
  )
  return assets.filter((asset) => {
    const plant = plants.find((p) => p.id === asset.plantId)
    if (!plant) return false
    return plantIds.has(asset.plantId) || clientIds.has(plant.clientId)
  })
}

function enrich(asset: Asset): AssetView {
  const plant = clientService.allPlants().find((p) => p.id === asset.plantId)
  const client = plant ? clientService.findById(plant.clientId) : undefined
  const controller = asset.controllerId
    ? assetsRemote.find((a) => a.id === asset.controllerId)
    : undefined
  return {
    ...cloneValue(asset),
    clientName: client?.name ?? 'Cliente não encontrado',
    plantName: plant?.name ?? 'Planta não encontrada',
    clientState: plant?.state ?? '',
    controllerName: controller ? `${controller.model} (${controller.serialNumber})` : undefined,
  }
}

async function validate(input: AssetInput, idToIgnore?: string): Promise<void> {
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
  const plant = clientService.allPlants().find((p) => p.id === input.plantId)
  if (!plant) throw new ValidationError('Planta não encontrada.')
  const serialTaken = assetsRemote
    .peek()
    .some(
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
    const controller = assetsRemote.find((a) => a.id === input.controllerId)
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
async function buildTimeline(assetId: string, context: AccessContext): Promise<AssetOrderItem[]> {
  const orders = await ordersForAccessAndTimeline()
  const canSeeValue = context.access.financial
  const namesById = await technicianNames()
  return orders
    .filter((o) => o.assetId === assetId)
    .sort((a, b) => a.openedAt.localeCompare(b.openedAt))
    .map(
      (o) =>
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
            technicianName: o.technicianId ? namesById.get(o.technicianId) : undefined,
            value: canSeeValue ? o.value : undefined,
          },
          context,
        ) as AssetOrderItem,
    )
}

export const assetService = {
  /** Lista de ativos visíveis para o perfil atual. */
  async list(): Promise<AssetView[]> {
    await assetsRemote.ensureHydrated()
    if (!assetsRemote.loaded) {
      throw new RemoteDataError(
        'Não foi possível carregar os ativos. Verifique sua conexão e tente novamente.',
      )
    }
    const context = currentAccessContext()
    const all = assetsRemote.peek().map(enrich)
    return cloneValue(await filterByAccess(all, context))
  },

  /** Busca um ativo visível para o perfil atual. */
  async get(id: string): Promise<AssetView> {
    await assetService.list()
    const context = currentAccessContext()
    const asset = assetsRemote.find((a) => a.id === id)
    if (!asset) throw new ValidationError('Ativo não encontrado.')
    const visible = await filterByAccess([enrich(asset)], context)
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
    const result = assetsRemote.peek().filter((asset) => {
      if (filter.plantId) return asset.plantId === filter.plantId
      if (filter.clientId)
        return (
          clientService.allPlants().find((p) => p.id === asset.plantId)?.clientId ===
          filter.clientId
        )
      return true
    })
    return cloneValue(result)
  },

  /** Lista de controladores da mesma planta, para ligar sensores. */
  async listControllers(plantId: string, excludeId?: string): Promise<AssetView[]> {
    await assetsRemote.ensureHydrated()
    const context = currentAccessContext()
    const all = assetsRemote
      .peek()
      .filter((a) => a.type === 'Controlador' && a.plantId === plantId && a.id !== excludeId)
      .map(enrich)
    return cloneValue(await filterByAccess(all, context))
  },

  /** Cria um ativo (gestor ou lider técnico). */
  async create(input: AssetInput): Promise<AssetView> {
    const context = currentAccessContext()
    if (!ASSET_WRITE_PROFILES.includes(context.profile)) {
      throw new PermissionDeniedError('Seu perfil não tem permissão para criar ativos.')
    }
    await assetsRemote.ensureHydrated()
    const clean: AssetInput = cloneValue(input)
    await validate(clean)
    const created = await assetsRemote.create({
      ...clean,
      id: '',
      createdAt: new Date().toISOString(),
    })
    return enrich(created)
  },

  /** Atualiza um ativo (gestor ou lider técnico). */
  async update(id: string, input: AssetInput): Promise<AssetView> {
    const context = currentAccessContext()
    if (!ASSET_WRITE_PROFILES.includes(context.profile)) {
      throw new PermissionDeniedError('Seu perfil não tem permissão para editar ativos.')
    }
    await assetsRemote.ensureHydrated()
    if (!assetsRemote.find((a) => a.id === id)) throw new ValidationError('Ativo não encontrado.')
    const clean: AssetInput = cloneValue(input)
    await validate(clean, id)
    const updated = await assetsRemote.update(id, { ...clean } as Partial<Asset>)
    // O tipo pode ter mudado para não-sensor: limpa campos exclusivos de sensor.
    if (clean.type !== 'Sensor de Umidade') {
      await assetsRemote.update(id, { installationPoint: undefined, controllerId: undefined })
      return enrich(assetsRemote.find((a) => a.id === id)!)
    }
    return enrich(updated)
  },

  /** Linha do tempo do ativo: ordens de serviço, em ordem cronológica. */
  async getTimeline(id: string): Promise<AssetOrderItem[]> {
    const context = currentAccessContext()
    return cloneValue(await buildTimeline(id, context))
  },
}
