import {
  PermissionDeniedError,
  canViewOrder,
  currentAccessContext,
  type AccessContext,
} from '@/services/accessControl'
import { ValidationError, clientService } from '@/services/clientService'
import { cloneValue, simulateLatency, todayKey } from '@/services/serviceUtils'
import {
  MODALITY_OPTIONS,
  exampleData,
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

/** Armazenamento em memória, semeado dos dados de exemplo. */
const store: { contracts: Contract[] } = {
  contracts: cloneValue(exampleData.contracts),
}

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

function nextId(): string {
  const numericIds = store.contracts
    .map((contract) => Number(contract.id.replace(/\D/g, '')))
    .filter((value) => Number.isFinite(value))
  const next = (numericIds.length > 0 ? Math.max(...numericIds) : 0) + 1
  return `ctr-${String(next).padStart(2, '0')}`
}

function toView(contract: Contract): ContractView {
  const client = clientService.findById(contract.clientId)
  const plants = clientService.plantsByClient(contract.clientId)
  const today = todayKey()
  return {
    ...cloneValue(contract),
    clientName: client?.name ?? 'Cliente removido',
    plantNames: contract.plantIds
      .map((plantId) => plants.find((plant) => plant.id === plantId)?.name ?? 'Planta removida')
      .filter(Boolean),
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

export const contractService = {
  /**
   * Conta quantas OS de cada uma das 8 modalidades foram abertas no mês
   * corrente, considerando apenas as ordens visíveis ao perfil atual
   * (mesma regra de visibilidade da listagem de OS).
   */
  async modalityCountsThisMonth(): Promise<ModalityCount[]> {
    await simulateLatency()
    const context = currentAccessContext()
    requireRead(context)
    const monthKey = currentMonthKey()
    return MODALITY_OPTIONS.map((modality) => ({
      modality,
      count: exampleData.orders.filter(
        (order) =>
          order.modality === modality &&
          typeof order.openedAt === 'string' &&
          order.openedAt.startsWith(monthKey) &&
          canViewOrder(context, order),
      ).length,
    }))
  },

  /** Lista os contratos visíveis ao perfil atual, ordenados por cliente. */
  async list(): Promise<ContractView[]> {
    await simulateLatency()
    const context = currentAccessContext()
    requireRead(context)
    const sorted = [...store.contracts].sort((a, b) =>
      toView(a).clientName.localeCompare(toView(b).clientName, 'pt-BR'),
    )
    return sorted.map((contract) => toView(contract))
  },

  /** Contratos ativos de um cliente (usado pela Nova OS e por exibições de OS). */
  listByClientSync(clientId: string): Contract[] {
    const context = currentAccessContext()
    requireRead(context)
    const today = todayKey()
    return cloneValue(
      store.contracts.filter(
        (contract) =>
          contract.clientId === clientId && contract.startsAt <= today && contract.endsAt >= today,
      ),
    )
  },

  /** Busca um contrato (gestor/comercial/líder). */
  async get(id: string): Promise<ContractView> {
    await simulateLatency()
    const context = currentAccessContext()
    requireRead(context)
    const contract = store.contracts.find((entry) => entry.id === id)
    if (!contract) throw new ContractValidationError('Contrato não encontrado.')
    return toView(contract)
  },

  /** Busca síncrona para exibições de OS: SLA do contrato vinculado. */
  getByIdSync(id: string): Contract | undefined {
    const contract = store.contracts.find((entry) => entry.id === id)
    return contract ? cloneValue(contract) : undefined
  },

  /** Cria um contrato (gestor ou comercial). */
  async create(input: ContractInput): Promise<ContractView> {
    await simulateLatency()
    const context = currentAccessContext()
    requireWrite(context)
    const clean = cloneValue(input)
    validate(clean)
    const contract: Contract = {
      id: nextId(),
      clientId: clean.clientId,
      plantIds: [...new Set(clean.plantIds)],
      startsAt: clean.startsAt,
      endsAt: clean.endsAt,
      monthlyValue: clean.monthlyValue,
      preventiveVisitsPerYear: clean.preventiveVisitsPerYear,
      sla: clean.sla,
      createdAt: todayKey(),
    }
    store.contracts.push(contract)
    return toView(contract)
  },

  /** Atualiza um contrato (gestor ou comercial). */
  async update(id: string, input: ContractInput): Promise<ContractView> {
    await simulateLatency()
    const context = currentAccessContext()
    requireWrite(context)
    const contract = store.contracts.find((entry) => entry.id === id)
    if (!contract) throw new ContractValidationError('Contrato não encontrado.')
    const clean = cloneValue(input)
    validate(clean)
    contract.clientId = clean.clientId
    contract.plantIds = [...new Set(clean.plantIds)]
    contract.startsAt = clean.startsAt
    contract.endsAt = clean.endsAt
    contract.monthlyValue = clean.monthlyValue
    contract.preventiveVisitsPerYear = clean.preventiveVisitsPerYear
    contract.sla = clean.sla
    return toView(contract)
  },

  /** Exclui um contrato (gestor ou comercial). Ordens antigas mantêm o texto do histórico. */
  async remove(id: string): Promise<void> {
    await simulateLatency()
    const context = currentAccessContext()
    requireWrite(context)
    const index = store.contracts.findIndex((entry) => entry.id === id)
    if (index === -1) throw new ContractValidationError('Contrato não encontrado.')
    store.contracts.splice(index, 1)
  },
}
