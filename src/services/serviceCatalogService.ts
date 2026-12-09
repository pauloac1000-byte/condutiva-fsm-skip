import { currentAccessContext, PermissionDeniedError, type AccessContext } from './accessControl'
import { RemoteCollection, toRemoteError } from './remoteStore'
import { cloneValue, simulateLatency } from './serviceUtils'
import {
  ASSET_TYPE_OPTIONS,
  BASE_DELIVERABLES,
  REPORT_ACTIVITY_TYPES,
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

/* ------------------------------------------------------------------ */
/* Camada remota (PocketBase — coleção tipos_servico)                  */
/* ------------------------------------------------------------------ */

type CatalogRecord = ServiceCatalogItem & { id: string }

/** Converte o registro do PocketBase para o item do catálogo usado nas telas. */
function mapRecord(record: Record<string, unknown> & { id: string }): CatalogRecord {
  return {
    id: record.id,
    name: String(record.nome ?? ''),
    description: String(record.descricao ?? ''),
    defaultDurationHours: Number(record.duracao_padrao_horas ?? 0),
    requiredSkill: (record.habilidade_exigida ?? 'Outros') as AssetType,
    typicalParts: Array.isArray(record.pecas_tipicas) ? (record.pecas_tipicas as string[]) : [],
    steps: Array.isArray(record.passos) ? (record.passos as ServiceCatalogStep[]) : [],
    deliverables: Array.isArray(record.entregaveis)
      ? (record.entregaveis as string[])
      : [...BASE_DELIVERABLES],
    reportActivityTypes: Array.isArray(record.tipos_atividade_relatorio)
      ? (record.tipos_atividade_relatorio as ReportActivityType[])
      : [],
    assignedProfiles: Array.isArray(record.perfis_designados)
      ? (record.perfis_designados as ProfileRole[])
      : [],
    archived: Boolean(record.arquivado),
    createdAt: typeof record.created === 'string' ? record.created.slice(0, 10) : '',
  }
}

/** Converte o item do catálogo para o registro da coleção tipos_servico. */
function toRecord(item: CatalogRecord): Record<string, unknown> {
  return {
    nome: item.name,
    descricao: item.description,
    duracao_padrao_horas: item.defaultDurationHours,
    habilidade_exigida: item.requiredSkill,
    pecas_tipicas: item.typicalParts,
    passos: item.steps,
    entregaveis: item.deliverables,
    tipos_atividade_relatorio: item.reportActivityTypes,
    perfis_designados: item.assignedProfiles,
    arquivado: item.archived,
  }
}

/**
 * Coleção remota com cache local (leitura offline) e gravação no PocketBase.
 * A API pública do serviço não muda — as telas continuam intactas.
 */
const remote = new RemoteCollection<CatalogRecord>(
  'tipos_servico',
  mapRecord,
  toRecord,
  'condutiva-remote-tipos-servico',
)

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
function visibleCatalog(context: AccessContext): CatalogRecord[] {
  const all = remote.peek()
  if (FULL_CATALOG_PROFILES.includes(context.profile)) return all
  // técnico / parceiro: apenas tipos designados ao seu perfil
  return all.filter((item) => (item.assignedProfiles ?? []).includes(context.profile))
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

/** Lista lida do cache remoto, já hidratado quando há conexão. */
async function catalogSnapshot(): Promise<CatalogRecord[]> {
  await remote.ensureHydrated()
  return remote.peek()
}

export const serviceCatalogService = {
  /**
   * Lista os tipos de serviço visíveis ao perfil atual, direto da coleção
   * tipos_servico no PocketBase (com cache offline).
   * Gestor/líder/comercial veem tudo (inclusive arquivados, com a flag).
   * Técnico/parceiro veem apenas os designados a eles, com o checklist.
   */
  async list(): Promise<ServiceCatalogItem[]> {
    await simulateLatency()
    const context = currentAccessContext()
    requireCatalogView(context)
    const snapshot = await catalogSnapshot()
    return snapshot
      .filter((item) =>
        FULL_CATALOG_PROFILES.includes(context.profile)
          ? true
          : (item.assignedProfiles ?? []).includes(context.profile),
      )
      .map((item) => applyViewRestrictions(item, context))
  },

  /** Busca um tipo de serviço visível ao perfil atual. */
  async get(id: string): Promise<ServiceCatalogItem> {
    await simulateLatency()
    const context = currentAccessContext()
    requireCatalogView(context)
    const snapshot = await catalogSnapshot()
    const item = snapshot
      .filter((entry) =>
        FULL_CATALOG_PROFILES.includes(context.profile)
          ? true
          : (entry.assignedProfiles ?? []).includes(context.profile),
      )
      .find((entry) => entry.id === id)
    if (!item) {
      throw new PermissionDeniedError('Tipo de serviço não encontrado ou sem permissão.')
    }
    return applyViewRestrictions(item, context)
  },

  /** Cria um novo tipo de serviço no PocketBase (gestor ou líder técnico). */
  async create(input: ServiceCatalogInput): Promise<ServiceCatalogItem> {
    await simulateLatency()
    const context = currentAccessContext()
    if (!CATALOG_WRITE_PROFILES.includes(context.profile)) {
      throw new PermissionDeniedError('Seu perfil não tem permissão para criar tipos de serviço.')
    }
    const clean: ServiceCatalogInput = cloneValue(input)
    validate(clean)
    const item: CatalogRecord = {
      id: '',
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
    try {
      return await remote.create(item)
    } catch (error) {
      throw toRemoteError(error, 'Falha ao salvar o tipo de serviço no servidor.')
    }
  },

  /** Atualiza um tipo de serviço existente no PocketBase (gestor ou líder). */
  async update(id: string, input: ServiceCatalogInput): Promise<ServiceCatalogItem> {
    await simulateLatency()
    const context = currentAccessContext()
    if (!CATALOG_WRITE_PROFILES.includes(context.profile)) {
      throw new PermissionDeniedError('Seu perfil não tem permissão para editar tipos de serviço.')
    }
    await remote.ensureHydrated()
    const item = remote.find((entry) => entry.id === id)
    if (!item) throw new ServiceCatalogValidationError('Tipo de serviço não encontrado.')
    const clean: ServiceCatalogInput = cloneValue(input)
    validate(clean)
    const updated: CatalogRecord = {
      ...item,
      name: clean.name.trim(),
      description: clean.description.trim(),
      defaultDurationHours: clean.defaultDurationHours,
      requiredSkill: clean.requiredSkill,
      typicalParts: clean.typicalParts.map((part) => part.trim()).filter(Boolean),
      steps: clean.steps.map((step, index) => ({
        id: step.id || `step-${Date.now()}-${index}`,
        text: step.text.trim(),
        requirePhoto: Boolean(step.requirePhoto),
        requireMeasurement: Boolean(step.requireMeasurement),
      })),
      reportActivityTypes: [...new Set(clean.reportActivityTypes)],
      assignedProfiles: [...new Set(clean.assignedProfiles)],
    }
    ensureDeliverables(updated)
    try {
      return await remote.update(id, updated)
    } catch (error) {
      throw toRemoteError(error, 'Falha ao atualizar o tipo de serviço no servidor.')
    }
  },

  /**
   * Arquiva (ou reativa) um tipo de serviço no PocketBase. Arquivado sai da
   * listagem padrão, mas fica no histórico para ordens antigas.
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
    await remote.ensureHydrated()
    const item = remote.find((entry) => entry.id === id)
    if (!item) throw new ServiceCatalogValidationError('Tipo de serviço não encontrado.')
    try {
      return await remote.update(id, { ...item, archived })
    } catch (error) {
      throw toRemoteError(error, 'Falha ao atualizar o tipo de serviço no servidor.')
    }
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
