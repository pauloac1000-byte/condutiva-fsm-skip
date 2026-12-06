import { currentAccessContext, PermissionDeniedError, type AccessContext } from './accessControl'
import { cloneValue, simulateLatency } from './serviceUtils'
import {
  ASSET_TYPE_OPTIONS,
  BASE_DELIVERABLES,
  REPORT_ACTIVITY_TYPES,
  exampleData,
  type AssetType,
  type ProfileRole,
  type ReportActivityType,
  type ServiceCatalogItem,
  type ServiceCatalogStep,
} from '../data/exampleData'

export { ASSET_TYPE_OPTIONS, REPORT_ACTIVITY_TYPES }
export type { AssetType, ProfileRole, ReportActivityType, ServiceCatalogItem, ServiceCatalogStep }

/** Entregáveis obrigatórios em todos os tipos de serviço (cópia defensiva). */
export const OBLIGATORY_DELIVERABLES: readonly string[] = BASE_DELIVERABLES

/** Dados de entrada do formulário de tipo de serviço. */
export interface ServiceCatalogInput {
  name: string
  description: string
  defaultDurationHours: number
  requiredSkill: AssetType
  typicalParts: string[]
  steps: ServiceCatalogStep[]
  reportActivityTypes: ReportActivityType[]
  assignedProfiles: ProfileRole[]
}

export class ServiceCatalogValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ServiceCatalogValidationError'
  }
}

/** Armazenamento em memória, semeado dos dados de exemplo. */
const store: { catalog: ServiceCatalogItem[] } = {
  catalog: cloneValue(exampleData.serviceCatalog),
}

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

const CALIBRATION_NAME = 'calibração'

/** Perfis que podem criar/editar/arquivar tipos de serviço. */
const CATALOG_WRITE_PROFILES: ProfileRole[] = ['gestor', 'lider']

/** Perfis que veem o catálogo completo (técnicos e parceiros também acessam). */
const FULL_CATALOG_PROFILES: ProfileRole[] = ['gestor', 'lider', 'comercial']

function requireCatalogView(context: AccessContext): void {
  if (
    !FULL_CATALOG_PROFILES.includes(context.profile) &&
    context.profile !== 'tecnico' &&
    context.profile !== 'parceiro'
  ) {
    throw new PermissionDeniedError('Seu perfil não tem permissão para ver o catálogo de serviços.')
  }
}

/** Tipos visíveis para o perfil: técnico/parceiro veem os designados a eles. */
function visibleCatalog(context: AccessContext): ServiceCatalogItem[] {
  if (FULL_CATALOG_PROFILES.includes(context.profile)) return store.catalog
  // técnico / parceiro: apenas tipos designados ao seu perfil
  return store.catalog.filter((item) => (item.assignedProfiles ?? []).includes(context.profile))
}

/**
 * Recorte por perfil antes de devolver à tela:
 * - técnico/parceiro recebem apenas os checklists dos tipos designados a eles;
 * - os demais perfis recebem tudo (edição só para gestor/líder).
 */
function applyViewRestrictions(
  item: ServiceCatalogItem,
  context: AccessContext,
): ServiceCatalogItem {
  const view = cloneValue(item)
  if (FULL_CATALOG_PROFILES.includes(context.profile)) return view
  // técnico / parceiro: somente os designados, apenas para consulta
  if (!(view.assignedProfiles ?? []).includes(context.profile)) {
    return { ...view, steps: [] }
  }
  return view
}

function validate(input: ServiceCatalogInput): void {
  if (!input.name.trim()) {
    throw new ServiceCatalogValidationError('Nome do tipo de serviço é obrigatório.')
  }
  if (input.name.trim().length < 3) {
    throw new ServiceCatalogValidationError('Informe um nome com pelo menos 3 caracteres.')
  }
  if (!ASSET_TYPE_OPTIONS.includes(input.requiredSkill)) {
    throw new ServiceCatalogValidationError('Habilidade exigida inválida.')
  }
  if (!Number.isFinite(input.defaultDurationHours) || input.defaultDurationHours <= 0) {
    throw new ServiceCatalogValidationError('Duração padrão deve ser um número de horas positivo.')
  }
  if (input.defaultDurationHours > 24) {
    throw new ServiceCatalogValidationError('Duração padrão não pode passar de 24 horas.')
  }
  if (input.description.trim().length < 10) {
    throw new ServiceCatalogValidationError('Descreva o escopo do serviço (mínimo 10 caracteres).')
  }
  // Peças: textos preenchidos e sem repetição.
  const parts = input.typicalParts.map((part) => part.trim()).filter(Boolean)
  const partKeys = new Set(parts.map(normalize))
  if (partKeys.size !== parts.length) {
    throw new ServiceCatalogValidationError('Há peças repetidas na lista de peças típicas.')
  }
  // Checklist: pelo menos um passo, textos preenchidos, sem repetição.
  if (input.steps.length === 0) {
    throw new ServiceCatalogValidationError('Adicione ao menos um passo ao checklist.')
  }
  const stepKeys = new Set<string>()
  for (const step of input.steps) {
    if (!step.text.trim()) {
      throw new ServiceCatalogValidationError('Preencha o texto de todos os passos do checklist.')
    }
    const key = normalize(step.text)
    if (stepKeys.has(key)) {
      throw new ServiceCatalogValidationError('Há passos repetidos no checklist.')
    }
    stepKeys.add(key)
  }
  // Atividades do relatório: exatamente os tipos fixos do sistema.
  const allowed = new Set(REPORT_ACTIVITY_TYPES)
  for (const activity of input.reportActivityTypes) {
    if (!allowed.has(activity)) {
      throw new ServiceCatalogValidationError(`Atividade inválida no relatório: ${activity}.`)
    }
  }
  // Perfis designados: apenas os cinco perfis simulados.
  for (const profile of input.assignedProfiles) {
    if (!['gestor', 'lider', 'comercial', 'tecnico', 'parceiro'].includes(profile)) {
      throw new ServiceCatalogValidationError(`Perfil designado inválido: ${profile}.`)
    }
  }
}

/** Garante os entregáveis obrigatórios e o laudo exclusivo da calibração. */
function ensureDeliverables(item: ServiceCatalogItem): void {
  const isCalibration = normalize(item.name).includes(CALIBRATION_NAME)
  const extra = item.deliverables.filter(
    (d) =>
      d !== 'Laudo de calibração' &&
      !BASE_DELIVERABLES.includes(d as (typeof BASE_DELIVERABLES)[number]),
  )
  item.deliverables = [...BASE_DELIVERABLES, ...extra]
  if (isCalibration) item.deliverables.push('Laudo de calibração')
}

function nextId(): string {
  const numericIds = store.catalog
    .map((item) => Number(item.id.replace(/\D/g, '')))
    .filter((value) => Number.isFinite(value))
  const next = (numericIds.length > 0 ? Math.max(...numericIds) : 0) + 1
  return `svc-${String(next).padStart(2, '0')}`
}

export const serviceCatalogService = {
  /**
   * Lista os tipos de serviço visíveis ao perfil atual.
   * Gestor/líder/comercial veem tudo (inclusive arquivados, com a flag).
   * Técnico/parceiro veem apenas os designados a eles, com o checklist.
   */
  async list(): Promise<ServiceCatalogItem[]> {
    await simulateLatency()
    const context = currentAccessContext()
    requireCatalogView(context)
    return visibleCatalog(context).map((item) => applyViewRestrictions(item, context))
  },

  /** Busca um tipo de serviço visível ao perfil atual. */
  async get(id: string): Promise<ServiceCatalogItem> {
    await simulateLatency()
    const context = currentAccessContext()
    requireCatalogView(context)
    const item = visibleCatalog(context).find((entry) => entry.id === id)
    if (!item) {
      throw new PermissionDeniedError('Tipo de serviço não encontrado ou sem permissão.')
    }
    return applyViewRestrictions(item, context)
  },

  /** Cria um novo tipo de serviço (gestor ou líder técnico). */
  async create(input: ServiceCatalogInput): Promise<ServiceCatalogItem> {
    await simulateLatency()
    const context = currentAccessContext()
    if (!CATALOG_WRITE_PROFILES.includes(context.profile)) {
      throw new PermissionDeniedError('Seu perfil não tem permissão para criar tipos de serviço.')
    }
    const clean: ServiceCatalogInput = cloneValue(input)
    validate(clean)
    const item: ServiceCatalogItem = {
      id: nextId(),
      name: clean.name.trim(),
      description: clean.description.trim(),
      defaultDurationHours: clean.defaultDurationHours,
      requiredSkill: clean.requiredSkill,
      typicalParts: clean.typicalParts.map((part) => part.trim()).filter(Boolean),
      steps: clean.steps.map((step, index) => ({
        id: `step-${Date.now()}-${index}`,
        text: step.text.trim(),
        requirePhoto: Boolean(step.requirePhoto),
        requireMeasurement: Boolean(step.requireMeasurement),
      })),
      deliverables: [...BASE_DELIVERABLES],
      reportActivityTypes: [...new Set(clean.reportActivityTypes)],
      assignedProfiles: [...new Set(clean.assignedProfiles)],
      archived: false,
      createdAt: new Date().toISOString().slice(0, 10),
    }
    ensureDeliverables(item)
    store.catalog.push(item)
    return cloneValue(item)
  },

  /** Atualiza um tipo de serviço existente (gestor ou líder técnico). */
  async update(id: string, input: ServiceCatalogInput): Promise<ServiceCatalogItem> {
    await simulateLatency()
    const context = currentAccessContext()
    if (!CATALOG_WRITE_PROFILES.includes(context.profile)) {
      throw new PermissionDeniedError('Seu perfil não tem permissão para editar tipos de serviço.')
    }
    const item = store.catalog.find((entry) => entry.id === id)
    if (!item) throw new ServiceCatalogValidationError('Tipo de serviço não encontrado.')
    const clean: ServiceCatalogInput = cloneValue(input)
    validate(clean)
    item.name = clean.name.trim()
    item.description = clean.description.trim()
    item.defaultDurationHours = clean.defaultDurationHours
    item.requiredSkill = clean.requiredSkill
    item.typicalParts = clean.typicalParts.map((part) => part.trim()).filter(Boolean)
    item.steps = clean.steps.map((step, index) => ({
      id: step.id || `step-${Date.now()}-${index}`,
      text: step.text.trim(),
      requirePhoto: Boolean(step.requirePhoto),
      requireMeasurement: Boolean(step.requireMeasurement),
    }))
    item.reportActivityTypes = [...new Set(clean.reportActivityTypes)]
    item.assignedProfiles = [...new Set(clean.assignedProfiles)]
    ensureDeliverables(item)
    return cloneValue(item)
  },

  /**
   * Arquiva (ou reativa) um tipo de serviço. Arquivado sai da listagem padrão,
   * mas fica no histórico para ordens antigas.
   */
  async setArchived(id: string, archived: boolean): Promise<ServiceCatalogItem> {
    await simulateLatency()
    const context = currentAccessContext()
    if (!CATALOG_WRITE_PROFILES.includes(context.profile)) {
      throw new PermissionDeniedError(
        archived
          ? 'Seu perfil não tem permissão para arquivar tipos de serviço.'
          : 'Seu perfil não tem permissão para reativar tipos de serviço.',
      )
    }
    const item = store.catalog.find((entry) => entry.id === id)
    if (!item) throw new ServiceCatalogValidationError('Tipo de serviço não encontrado.')
    item.archived = archived
    return cloneValue(item)
  },

  /**
   * Tipos de atividade aceitos no relatório de serviço (fixos, uso futuro
   * pelo formulário de relatório).
   */
  async listReportActivityTypes(): Promise<ReportActivityType[]> {
    await simulateLatency()
    return cloneValue([...REPORT_ACTIVITY_TYPES])
  },
}
