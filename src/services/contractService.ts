import {
  PermissionDeniedError,
  canViewOrder,
  currentAccessContext,
  type AccessContext,
} from '@/services/accessControl'
import { ValidationError, clientService, type Client, type Plant } from '@/services/clientService'
import { cloneValue, todayKey } from '@/services/serviceUtils'
import { RemoteCollection, type PbRecord } from '@/services/remoteStore'
import {
  MODALITY_OPTIONS,
  type Contract,
  type ContractSla,
  type Priority,
  type ServiceModality,
} from '@/data/exampleData'

export type { Contract, ContractSla }

/** Prioridades aceitas no SLA do contrato, na ordem de exibição. */
export const SLA_PRIORITIES: Priority[] = ['Crítica', 'Alta', 'Média', 'Baixa']

/** Entrada do formulário de contrato de serviço. */
export interface ContractInput {
  clientId: string
  plantIds: string[]
  startsAt: string
  endsAt: string
  monthlyValue: number
  preventiveVisitsPerYear: number
  sla: ContractSla[]
}

/** Contagem de OS de uma modalidade abertas no mês corrente. */
export interface ModalityCount {
  modality: ServiceModality
  count: number
}

export interface ContractView extends Contract {
  clientName: string
  plantNames: string[]
  /** Contrato dentro da vigência hoje. */
  active: boolean
}

export class ContractValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ContractValidationError'
  }
}

/** Perfis que podem criar/editar contratos. */
const CONTRACT_WRITE_PROFILES: AccessContext['profile'][] = ['gestor', 'comercial']

/** Perfis que podem consultar contratos (técnico/parceiro não veem). */
const CONTRACT_READ_PROFILES: AccessContext['profile'][] = ['gestor', 'comercial', 'lider']

/* ------------------------------------------------------------------ */
/* Coleção remota `contratos` (PocketBase) com cache local             */
/* ------------------------------------------------------------------ */

type ContractRecord = {
  id: string
  inicia_em?: string
  termina_em?: string
  valor_mensal?: number
  visitas_preventivas_ano?: number
  sla?: unknown
  cliente?: string
  plantas?: unknown
  created?: string
}

function jsonValue<T>(value: unknown, fallback: T): T {
  if (value === null || value === undefined || value === '') return fallback
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value)
      return (parsed ?? fallback) as T
    } catch {
      return fallback
    }
  }
  return value as T
}

const dateOnly = (value?: string): string => (value ?? '').slice(0, 10)

function contractFromRecord(record: ContractRecord): Contract {
  return {
    id: record.id,
    clientId: record.cliente ?? '',
    plantIds: jsonValue<string[]>(record.plantas, []),
    startsAt: dateOnly(record.inicia_em),
    endsAt: dateOnly(record.termina_em),
    monthlyValue: record.valor_mensal ?? 0,
    preventiveVisitsPerYear: record.visitas_preventivas_ano ?? 0,
    sla: jsonValue<ContractSla[]>(record.sla, []),
    createdAt: dateOnly(record.created) || todayKey(),
  }
}

function contractToRecord(contract: Contract): Record<string, unknown> {
  return {
    inicia_em: contract.startsAt,
    termina_em: contract.endsAt,
    valor_mensal: contract.monthlyValue,
    visitas_preventivas_ano: contract.preventiveVisitsPerYear,
    sla: contract.sla,
    cliente: contract.clientId,
    plantas: contract.plantIds,
  }
}

const contractsRemote = new RemoteCollection<Contract>(
  'contratos',
  contractFromRecord,
  contractToRecord,
  'condutiva-remote-contratos',
)

function requireRead(context: AccessContext): void {
  if (!CONTRACT_READ_PROFILES.includes(context.profile)) {
    throw new PermissionDeniedError(
      'Seu perfil não tem permissão para consultar contratos de serviço.',
    )
  }
}

function requireWrite(context: AccessContext): void {
  if (!CONTRACT_WRITE_PROFILES.includes(context.profile)) {
    throw new PermissionDeniedError(
      'Apenas o Gestor ou o Comercial pode gerenciar contratos de serviço.',
    )
  }
}

function normalize(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/

function validate(input: ContractInput): void {
  if (!input.clientId) {
    throw new ContractValidationError('Selecione o cliente do contrato.')
  }
  const client = clientService.findById(input.clientId)
  if (!client) {
    throw new ContractValidationError('Cliente não encontrado no cadastro.')
  }
  const clientPlants = clientService.plantsByClient(input.clientId)
  if (input.plantIds.length === 0) {
    throw new ContractValidationError('Selecione ao menos uma planta coberta pelo contrato.')
  }
  const knownPlants = new Set(clientPlants.map((plant) => plant.id))
  for (const plantId of input.plantIds) {
    if (!knownPlants.has(plantId)) {
      throw new ContractValidationError(
        'Há planta selecionada fora do cadastro do cliente escolhido.',
      )
    }
  }
  if (!DATE_PATTERN.test(input.startsAt) || !DATE_PATTERN.test(input.endsAt)) {
    throw new ContractValidationError('Informe as datas de início e fim da vigência.')
  }
  if (input.endsAt <= input.startsAt) {
    throw new ContractValidationError('A vigência final deve ser posterior à inicial.')
  }
  if (!Number.isFinite(input.monthlyValue) || input.monthlyValue <= 0) {
    throw new ContractValidationError('Informe um valor mensal positivo.')
  }
  if (
    !Number.isInteger(input.preventiveVisitsPerYear) ||
    input.preventiveVisitsPerYear < 0 ||
    input.preventiveVisitsPerYear > 52
  ) {
    throw new ContractValidationError(
      'Informe as visitas preventivas por ano (número inteiro de 0 a 52).',
    )
  }
  // SLA: uma linha por prioridade, com primeira resposta e solução positivas,
  // solução nunca menor que a primeira resposta.
  const seen = new Set<string>()
  for (const entry of input.sla) {
    if (!SLA_PRIORITIES.includes(entry.priority)) {
      throw new ContractValidationError(`Prioridade inválida no SLA: ${entry.priority}.`)
    }
    const key = normalize(entry.priority)
    if (seen.has(key)) {
      throw new ContractValidationError(
        `Há mais de uma linha de SLA para a prioridade ${entry.priority}.`,
      )
    }
    seen.add(key)
    if (
      !Number.isFinite(entry.firstResponseHours) ||
      entry.firstResponseHours <= 0 ||
      !Number.isFinite(entry.resolutionHours) ||
      entry.resolutionHours <= 0
    ) {
      throw new ContractValidationError(
        `Preencha primeira resposta e solução em horas úteis para a prioridade ${entry.priority}.`,
      )
    }
    if (entry.resolutionHours < entry.firstResponseHours) {
      throw new ContractValidationError(
        `Na prioridade ${entry.priority}, a solução não pode ser mais rápida que a primeira resposta.`,
      )
    }
  }
}

/** Nome do cliente + nomes das plantas para a exibição (tolerante a cache vazio). */
function displayNames(contract: Contract): { clientName: string; plantNames: string[] } {
  const client: Client | undefined = clientService.findById(contract.clientId)
  const plants: Plant[] = clientService.allPlants()
  return {
    clientName: client?.name ?? 'Cliente removido',
    plantNames: contract.plantIds
      .map((plantId) => plants.find((plant) => plant.id === plantId)?.name ?? 'Planta removida')
      .filter(Boolean),
  }
}

function toView(contract: Contract): ContractView {
  const { clientName, plantNames } = displayNames(contract)
  const today = todayKey()
  return {
    ...cloneValue(contract),
    clientName,
    plantNames,
    active: contract.startsAt <= today && contract.endsAt >= today,
  }
}

/** SLA do contrato para uma prioridade (ou undefined quando não prevista). */
export function slaForPriority(contract: Contract, priority: Priority): ContractSla | undefined {
  return contract.sla.find((entry) => entry.priority === priority)
}

/**
 * Mês corrente (AAAA-MM) da data de hoje, no fuso local — mesmo formato de
 * `openedAt` das ordens de serviço.
 */
function currentMonthKey(): string {
  const now = new Date()
  now.setHours(12, 0, 0, 0)
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`
}

/** Ordens de serviço visíveis, lidas do cache do orderService (evita ciclo de import). */
function visibleOrders(context: AccessContext): Array<{
  modality?: string
  openedAt?: string
}> {
  const cache: PbRecord[] = []
  try {
    // Import preguiçoso: orderService importa este módulo para o tipo Contract.
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const cached = window.localStorage.getItem('condutiva-remote-ordens')
    if (cached) {
      const parsed: unknown = JSON.parse(cached)
      if (Array.isArray(parsed)) cache.push(...(parsed as PbRecord[]))
    }
  } catch {
    // Sem cache: contagem fica em zero até a próxima carga de OS.
  }
  return cache.filter((order) => canViewOrder(context, order as never)) as Array<{
    modality?: string
    openedAt?: string
  }>
}

export const contractService = {
  /**
   * Conta quantas OS de cada uma das 8 modalidades foram abertas no mês
   * corrente, considerando apenas as ordens visíveis ao perfil atual
   * (mesma regra de visibilidade da listagem de OS).
   */
  async modalityCountsThisMonth(): Promise<ModalityCount[]> {
    const context = currentAccessContext()
    requireRead(context)
    const monthKey = currentMonthKey()
    const orders = visibleOrders(context)
    return MODALITY_OPTIONS.map((modality) => ({
      modality,
      count: orders.filter(
        (order) =>
          order.modality === modality &&
          typeof order.openedAt === 'string' &&
          order.openedAt.startsWith(monthKey),
      ).length,
    }))
  },

  /** Lista os contratos visíveis ao perfil atual, ordenados por cliente. */
  async list(): Promise<ContractView[]> {
    await contractsRemote.ensureHydrated()
    if (!contractsRemote.loaded) {
      throw new ContractValidationError(
        'Não foi possível carregar os contratos. Verifique sua conexão e tente novamente.',
      )
    }
    const context = currentAccessContext()
    requireRead(context)
    return [...contractsRemote.peek()]
      .sort((a, b) => toView(a).clientName.localeCompare(toView(b).clientName, 'pt-BR'))
      .map((contract) => toView(contract))
  },

  /** Contratos ativos de um cliente (usado pela Nova OS e por exibições de OS). */
  listByClientSync(clientId: string): Contract[] {
    const context = currentAccessContext()
    requireRead(context)
    const today = todayKey()
    return cloneValue(
      contractsRemote
        .peek()
        .filter(
          (contract) =>
            contract.clientId === clientId &&
            contract.startsAt <= today &&
            contract.endsAt >= today,
        ),
    )
  },

  /** Busca um contrato (gestor/comercial/líder). */
  async get(id: string): Promise<ContractView> {
    await contractsRemote.ensureHydrated()
    const context = currentAccessContext()
    requireRead(context)
    const contract = contractsRemote.find((entry) => entry.id === id)
    if (!contract) throw new ContractValidationError('Contrato não encontrado.')
    return toView(contract)
  },

  /** Busca síncrona para exibições de OS: SLA do contrato vinculado. */
  getByIdSync(id: string): Contract | undefined {
    const contract = contractsRemote.find((entry) => entry.id === id)
    return contract ? cloneValue(contract) : undefined
  },

  /** Cria um contrato (gestor ou comercial). */
  async create(input: ContractInput): Promise<ContractView> {
    const context = currentAccessContext()
    requireWrite(context)
    await contractsRemote.ensureHydrated()
    const clean = cloneValue(input)
    validate(clean)
    const created = await contractsRemote.create({
      id: '',
      clientId: clean.clientId,
      plantIds: [...new Set(clean.plantIds)],
      startsAt: clean.startsAt,
      endsAt: clean.endsAt,
      monthlyValue: clean.monthlyValue,
      preventiveVisitsPerYear: clean.preventiveVisitsPerYear,
      sla: clean.sla,
      createdAt: todayKey(),
    })
    return toView(created)
  },

  /** Atualiza um contrato (gestor ou comercial). */
  async update(id: string, input: ContractInput): Promise<ContractView> {
    const context = currentAccessContext()
    requireWrite(context)
    await contractsRemote.ensureHydrated()
    const contract = contractsRemote.find((entry) => entry.id === id)
    if (!contract) throw new ContractValidationError('Contrato não encontrado.')
    const clean = cloneValue(input)
    validate(clean)
    const updated = await contractsRemote.update(id, {
      clientId: clean.clientId,
      plantIds: [...new Set(clean.plantIds)],
      startsAt: clean.startsAt,
      endsAt: clean.endsAt,
      monthlyValue: clean.monthlyValue,
      preventiveVisitsPerYear: clean.preventiveVisitsPerYear,
      sla: clean.sla,
    })
    return toView(updated)
  },

  /** Exclui um contrato (gestor ou comercial). Ordens antigas mantêm o texto do histórico. */
  async remove(id: string): Promise<void> {
    const context = currentAccessContext()
    requireWrite(context)
    await contractsRemote.ensureHydrated()
    const contract = contractsRemote.find((entry) => entry.id === id)
    if (!contract) throw new ContractValidationError('Contrato não encontrado.')
    await contractsRemote.remove(id)
  },
}
