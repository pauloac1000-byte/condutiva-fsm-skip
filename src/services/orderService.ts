import {
  AGREED_DEADLINE_MODALITIES,
  GARANTIA_DEFAULT_DEADLINE_DAYS,
  MODALITY_OPTIONS,
  REPORT_ACTIVITY_TYPES,
  exampleData,
  type AdditionalItem,
  type OrderOrigin,
  type OrderStatus,
  type Priority,
  type ReportActivityType,
  type ServiceModality,
  type ServiceOrder,
  type ServiceType,
} from '@/data/exampleData'
import {
  PermissionDeniedError,
  canViewOrder,
  currentAccessContext,
  requireOrderMutation,
  requirePermission,
  type AccessContext,
} from '@/services/accessControl'
import { ValidationError, clientService, type SuggestedClientData } from '@/services/clientService'
import {
  CLOSED_STATUSES,
  DELIVERABLE_GATED_STATUSES,
  STATUS_CHART_COLORS,
} from '@/services/orderLifecycle'
import { notifyNewProposalOrder } from '@/services/alertService'
import { cloneValue, todayKey } from '@/services/serviceUtils'
import { RemoteDataError } from '@/services/remoteStore'
import { ordersRemote, type StoredOrder } from '@/services/orderRemote'
import { hydrateOrderClientData } from '@/services/orderClientHydrator'

import { contractService, type Contract } from '@/services/contractService'
import { openAcceptanceBlocks } from '@/services/acceptanceRules'
import { stripFinancial } from '@/services/accessControl'
import { configService, type SlaPrazos } from '@/services/configService'

export type {
  AdditionalItem,
  OrderOrigin,
  OrderStatus,
  Priority,
  ServiceOrder,
  ServiceType,
  ServiceModality,
}
export { MODALITY_OPTIONS }
export { GARANTIA_DEFAULT_DEADLINE_DAYS, REPORT_ACTIVITY_TYPES }

/** Campos da proposta que originou a OS (visibilidade filtrada por perfil). */
export interface OrderProposalInfo {
  /** Número da proposta comercial de origem. */
  proposalNumber?: string
  /** Número da OS no ERP M8. */
  erpOrderNumber?: string
  salesperson?: string
  contractedScope?: string
  plannedHours?: number
  plannedTravelHours?: number
  value?: number
}

export interface OrderFilters {
  technicianId?: string
  clientId?: string
  statuses?: OrderStatus[]
  validationPending?: boolean
  modality?: ServiceModality
}

/**
 * Entradas obrigatórias do relatório de serviço (regra do prompt 21):
 * toda OS precisa destas evidências conferidas antes de ser concluída;
 * com calibração na OS, soma-se o laudo de calibração por sensor.
 */
export const REQUIRED_DELIVERABLES = [
  { id: 'relatorio-servico', label: 'Relatório de serviço' },
  { id: 'aceite-cliente', label: 'Evidência de aceite do cliente' },
  { id: 'laudo-calibracao', label: 'Laudo de calibração por sensor' },
] as const

export type DeliverableId = (typeof REQUIRED_DELIVERABLES)[number]['id']

/** Estado de conferência dos entregáveis obrigatórios da OS. */
export interface DeliverableState {
  id: DeliverableId
  label: string
  checked: boolean
  checkedBy?: string
  checkedAt?: string
}

/** Entregáveis exigidos por ESTA OS (laudo de calibração só quando calibra). */
export function requiredDeliverablesFor(order: ServiceOrder): DeliverableState[] {
  const needsCalibration =
    (order.activities?.includes('calibração') ?? false) || Boolean(order.product?.trim())
  return REQUIRED_DELIVERABLES.filter(
    (item) => needsCalibration || item.id !== 'laudo-calibracao',
  ).map((item) => ({
    id: item.id,
    label: item.label,
    checked: Boolean(order.deliverables?.[item.id]?.checked),
    checkedBy: order.deliverables?.[item.id]?.checkedBy,
    checkedAt: order.deliverables?.[item.id]?.checkedAt,
  }))
}

/** Todos os entregáveis obrigatórios desta OS estão conferidos? */
export function deliverablesComplete(order: ServiceOrder): boolean {
  return requiredDeliverablesFor(order).every((item) => item.checked)
}

/** Entrada da abertura manual de OS com os dados do cliente JÁ APROVADOS. */
export interface CreateManualOrderInput {
  /**
   * Número da OS escolhido/editado pelo operador no formato "OS xxxx"
   * (ex.: "OS 3060", extraído do PDF importado). Quando vazio, a numeração
   * automática OS-AAAA-0001 entra no lugar.
   */
  orderNumber?: string
  type: ServiceType
  description: string
  value?: number
  /** Modalidade do atendimento (uma das 8). */
  modality: ServiceModality
  /** Obrigatório quando a modalidade é "Garantia": ativo vinculado. */
  assetId?: string
  /** Obrigatório nas modalidades avulsas: prazo combinado na proposta (AAAA-MM-DD). */
  proposalDeadline?: string
  /**
   * Modalidade Garantia: prazo sugerido (pré-preenchido com o padrão
   * configurável GARANTIA_DEFAULT_DEADLINE_DAYS e ajustável na tela).
   */
  warrantyDeadline?: string
  /** Obrigatório quando a modalidade é "Contrato de Serviço". */
  contractId?: string
  /** Atividades a executar (multi-seleção; tipos fixos do relatório). */
  activities?: ReportActivityType[]
  /** Produto calibrado quando alguma atividade é calibração (ex.: milho). */
  product?: string
  /** Prioridade da OS (baixa, média, alta, parada de produção). */
  priority?: Priority
  /** Origem da abertura (proposta aceita, e-mail, WhatsApp, telefone, portal, preventiva). */
  origin?: OrderOrigin
  /** Dados aprovados no painel "Aprovar dados sugeridos" do autocomplete. */
  approvedClient: SuggestedClientData
}

/** SLA aplicável à OS — existe apenas em modalidade "Contrato de Serviço". */
export function slaForOrder(order: ServiceOrder): Contract | undefined {
  if (order.modality !== 'Contrato de Serviço' || !order.contractId) return undefined
  return contractService.getByIdSync(order.contractId)
}

/* ------------------------------------------------------------------ */
/* Camada de dados: coleção ordens_servico (cache offline incluso)     */
/* ------------------------------------------------------------------ */

/** Carrega as ordens do banco (cache); falha clara quando não há nada. */
async function loadStoredOrders(): Promise<StoredOrder[]> {
  await ordersRemote.ensureHydrated()
  if (!ordersRemote.loaded) {
    throw new RemoteDataError(
      'Não foi possível carregar as ordens de serviço. Verifique sua conexão e tente novamente.',
    )
  }
  // Nomes de cliente/planta vêm dos vínculos reais do banco (relações
  // cliente/planta), não só do json `extras` — que fica vazio nas OS semeadas.
  await hydrateOrderClientData()
  return ordersRemote.peek()
}

/** Busca a ordem pelo id público (OS-AAAA-0000) ou pelo id do registro. */
export async function findStoredOrder(id: string): Promise<StoredOrder | undefined> {
  const orders = await loadStoredOrders()
  return orders.find((item) => item.id === id || item.pbId === id)
}

function findVisibleStored(id: string, context: AccessContext): Promise<StoredOrder> {
  return (async () => {
    const order = await findStoredOrder(id)
    if (!order) throw new Error('Ordem de serviço não encontrada.')
    if (!canViewOrder(context, order)) {
      throw new PermissionDeniedError(
        'Esta ordem de serviço não está disponível para o seu perfil.',
      )
    }
    return order
  })()
}

/**
 * Aplica a mutação na ordem e grava no banco (coleção ordens_servico),
 * devolvendo a visão filtrada pelo perfil.
 */
export async function mutateStored(
  id: string,
  context: AccessContext,
  mutate: (draft: StoredOrder) => void,
): Promise<ServiceOrder> {
  const stored = await findVisibleStored(id, context)
  const draft = cloneValue(stored)
  mutate(draft)
  const updated = await ordersRemote.update(stored.pbId, draft)
  return orderView(updated, context)
}

function appendHistory(order: ServiceOrder, event: string, author: string): void {
  order.history.push({
    id: `${order.id}-H${Date.now()}`,
    date: new Date().toISOString(),
    event,
    author,
  })
}

const DELIVERABLE_LABELS: Record<string, string> = {
  'relatorio-servico': 'Relatório de serviço',
  'aceite-cliente': 'Evidência de aceite do cliente',
  'laudo-calibracao': 'Laudo de calibração por sensor',
}

function labelForDeliverable(id: DeliverableId): string {
  return DELIVERABLE_LABELS[id] ?? id
}

/**
 * Visão da OS já filtrada por perfil: técnico e parceiro veem apenas os itens
 * adicionais aprovados e stripFinancial remove todos os valores. O filtro de
 * valores e de itens fica AQUI, não na interface.
 */
function orderView(order: ServiceOrder, context: AccessContext): ServiceOrder {
  const clone = cloneValue(order)
  if (clone.additionalItems && (context.profile === 'tecnico' || context.profile === 'parceiro')) {
    clone.additionalItems = clone.additionalItems.filter((item) => item.status === 'Aprovado')
  }
  return stripFinancialView(clone, context)
}

function stripFinancialView(order: ServiceOrder, context: AccessContext): ServiceOrder {
  const view = stripFinancial(cloneValue(order), context)
  if (!context.access.financial) delete view.value
  return view
}

function inferServiceType(title: string): ServiceType {
  const titleLower = title.toLowerCase()
  if (titleLower.includes('sensor')) return 'Instalação de Sensores'
  if (titleLower.includes('painel') || titleLower.includes('nr-10'))
    return 'Manutenção de Painel Elétrico'
  if (
    titleLower.includes('automação') ||
    titleLower.includes('supervisório') ||
    titleLower.includes('telemetria')
  )
    return 'Comissionamento de Automação'
  if (titleLower.includes('calibra')) return 'Calibração'
  return 'Laudo Técnico'
}

/** Prazo: data base (AAAA-MM-DD) + dias, no formato AAAA-MM-DD. */
function deadlineFrom(base: string, days: number): string {
  const date = new Date(`${base}T12:00:00`)
  date.setDate(date.getDate() + days)
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, '0'),
    String(date.getDate()).padStart(2, '0'),
  ].join('-')
}

/** Fallback fixo usado quando a configuração (tela Configurações) não carrega. */
const SLA_PADRAO_DIAS = 15

/**
 * Tabela de SLA salva na tela Configurações (coleção configuracoes_gerais,
 * hook /backend/v1/condutiva/config). Devolve null quando a configuração
 * não carrega — o chamador mantém o fallback atual.
 */
export async function slaConfigurado(): Promise<SlaPrazos | null> {
  try {
    const config = await configService.load()
    return config.sla
  } catch {
    return null
  }
}

/** Dias de prazo pela prioridade; null quando a config não está disponível. */
async function slaDias(prioridade: Priority): Promise<number | null> {
  const sla = await slaConfigurado()
  if (!sla) return null
  const dias = sla[prioridade]
  return Number.isFinite(dias) && dias >= 0 ? dias : null
}

/**
 * Numeração automática no formato OS-AAAA-0001: ano da abertura +
 * sequencial por ano. Válido para OS manual e importada. Usa o cache local
 * das ordens já carregadas; a unicidade real garante o campo único `numero`.
 */
function nextOrderNumber(orders: StoredOrder[]): { id: string; year: number } {
  const year = new Date().getFullYear()
  const maxNumber = orders.reduce((max, order) => {
    const match = order.id.match(/^OS-(\d{4})-(\d+)$/)
    return match && Number(match[1]) === year ? Math.max(max, Number(match[2])) : max
  }, 0)
  return { id: `OS-${year}-${String(maxNumber + 1).padStart(4, '0')}`, year }
}

export const orderService = {
  async list(filters: OrderFilters = {}): Promise<ServiceOrder[]> {
    const context = currentAccessContext()
    const orders = (await loadStoredOrders()).filter((order) => {
      if (!canViewOrder(context, order)) return false
      if (filters.technicianId && order.technicianId !== filters.technicianId) return false
      if (filters.clientId && order.clientId !== filters.clientId) return false
      if (filters.statuses && !filters.statuses.includes(order.status)) return false
      if (filters.modality && order.modality !== filters.modality) return false
      if (
        filters.validationPending !== undefined &&
        order.validationPending !== filters.validationPending
      )
        return false
      return true
    })
    return cloneValue(orders).map((order) => orderView(order, context))
  },

  async getById(id: string): Promise<ServiceOrder | null> {
    const context = currentAccessContext()
    const stored = await findStoredOrder(id)
    if (!stored || !canViewOrder(context, stored)) return null
    return orderView(stored, context)
  },

  /**
   * Muda o status da OS registrando no histórico {data, hora, usuário} e a
   * transição status anterior → novo. Regras:
   * - os entregáveis obrigatórios são exigidos para ir a "Concluída" ou
   *   "Faturada" (a conferência ocorre em "Concluída" com validação pendente);
   * - só o Líder Técnico ou o Gestor concluem (recusa clara para os demais).
   */
  async updateStatus(id: string, status: OrderStatus, author: string): Promise<ServiceOrder> {
    const context = currentAccessContext()
    await findVisibleStored(id, context)
    requireOrderMutation(context, await findStoredOrder(id).then((o) => o!), 'alterar o status de')
    const stored = await findStoredOrder(id)
    if (!stored) throw new Error('Ordem de serviço não encontrada.')
    if (stored.status === status) return orderView(stored, context)
    const closing = DELIVERABLE_GATED_STATUSES.includes(status)
    if (closing) {
      if (context.profile !== 'gestor' && context.profile !== 'lider') {
        throw new PermissionDeniedError(
          'Apenas o Líder Técnico ou o Gestor pode concluir uma ordem de serviço.',
        )
      }
      if (status === 'Faturada' && stored.status !== 'Concluída') {
        throw new ValidationError('Conclua a ordem de serviço antes de faturá-la.')
      }
      if (!deliverablesComplete(stored)) {
        const missing = requiredDeliverablesFor(stored)
          .filter((item) => !item.checked)
          .map((item) => item.label)
          .join(', ')
        throw new ValidationError(
          `Não é possível concluir: entregáveis obrigatórios pendentes de conferência (${missing}). ` +
            'Marque-os como conferidos na seção Entregáveis da ordem.',
        )
      }
      // Aceite incontestável: pendência de aceite sem tratativa bloqueia o
      // fechamento, e aceite por e-mail só vale com aprovação do Líder.
      const openAcceptanceIssues = openAcceptanceBlocks(stored)
      if (openAcceptanceIssues.length > 0) {
        throw new ValidationError(
          `Não é possível concluir: ${openAcceptanceIssues.join('; ')}. ` +
            'Trate na seção "Aceite do cliente" da ordem.',
        )
      }
    }
    const previousStatus = stored.status
    const concludedAt = status === 'Concluída' ? new Date().toISOString().slice(0, 10) : undefined
    return mutateStored(id, context, (draft) => {
      draft.status = status
      if (status === 'Concluída') {
        draft.concludedAt = concludedAt
        for (const item of requiredDeliverablesFor(draft)) {
          if (!draft.deliverables[item.id]) {
            draft.deliverables[item.id] = { checked: false }
          }
        }
      } else if (draft.concludedAt) {
        draft.concludedAt = undefined
      }
      appendHistory(
        draft,
        `mudou o status de ${previousStatus} para ${status}`,
        author || context.userName,
      )
    })
  },

  /**
   * Marca (ou desmarca) um entregável obrigatório como conferido. A conferência
   * é registrada com data, hora e usuário, e o histórico guarda o evento.
   */
  async setDeliverableChecked(
    id: string,
    deliverableId: DeliverableId,
    checked: boolean,
    author: string,
  ): Promise<ServiceOrder> {
    const context = currentAccessContext()
    const stored = await findVisibleStored(id, context)
    requireOrderMutation(context, stored, 'conferir entregáveis de')
    const known = REQUIRED_DELIVERABLES.some((item) => item.id === deliverableId)
    if (!known) throw new ValidationError('Entregável desconhecido.')
    return mutateStored(id, context, (draft) => {
      const deliverable = (draft.deliverables ??= {})
      deliverable[deliverableId] = {
        checked,
        checkedBy: checked ? author || context.userName : undefined,
        checkedAt: checked ? new Date().toISOString() : undefined,
      }
      appendHistory(
        draft,
        `${checked ? 'conferiu' : 'desmarcou'} o entregável "${labelForDeliverable(deliverableId)}"`,
        author || context.userName,
      )
    })
  },

  async reassign(
    id: string,
    technicianId: string,
    technicianName: string,
    author: string,
  ): Promise<ServiceOrder> {
    const context = currentAccessContext()
    const stored = await findVisibleStored(id, context)
    requirePermission(context, 'canReassign', 'reatribuir ordens de serviço')
    requireOrderMutation(context, stored, 'reatribuir')
    return mutateStored(id, context, (draft) => {
      draft.technicianId = technicianId
      appendHistory(draft, `foi reatribuída para ${technicianName}`, author)
    })
  },

  async updatePriority(id: string, priority: Priority, author: string): Promise<ServiceOrder> {
    const context = currentAccessContext()
    const stored = await findVisibleStored(id, context)
    requirePermission(context, 'canChangePriority', 'alterar a prioridade de ordens')
    requireOrderMutation(context, stored, 'alterar a prioridade de')
    return mutateStored(id, context, (draft) => {
      draft.priority = priority
      appendHistory(draft, `teve a prioridade alterada para ${priority}`, author)
    })
  },

  async registerExecution(id: string, author: string): Promise<ServiceOrder> {
    const context = currentAccessContext()
    const stored = await findVisibleStored(id, context)
    requireOrderMutation(context, stored, 'registrar execução em')
    // Quem executa NÃO valida: a execução registrada marca a OS como concluída
    // com validação pendente — a conferência do Líder Técnico/Gestor vira o
    // selo "Validada" (validationPending=false).
    return mutateStored(id, context, (draft) => {
      draft.status = 'Concluída'
      draft.validationPending = true
      appendHistory(
        draft,
        'registrou a execução; ordem enviada para conferência dos entregáveis',
        author || context.userName,
      )
    })
  },

  async approveExecution(id: string, author: string): Promise<ServiceOrder> {
    const context = currentAccessContext()
    const stored = await findVisibleStored(id, context)
    requirePermission(context, 'canValidatePartner', 'aprovar execução de parceiros')
    requireOrderMutation(context, stored, 'aprovar a execução de')
    return mutateStored(id, context, (draft) => {
      draft.validationPending = false
      appendHistory(draft, 'teve a execução do parceiro aprovada', author)
    })
  },

  /**
   * Abre uma OS manualmente, gravando nela os dados do cliente e da planta
   * JÁ APROVADOS no painel "Aprovar dados sugeridos" do autocomplete.
   * Regras por modalidade:
   * - "Garantia": exige ativo vinculado (custo absorvido pela Condutiva);
   * - avulsas: exigem o prazo combinado com o cliente na proposta, sem SLA;
   * - "Contrato de Serviço": exige contrato ativo — SLA vem do contrato.
   */
  async createManual(input: CreateManualOrderInput): Promise<ServiceOrder> {
    const context = currentAccessContext()
    if (context.profile !== 'gestor' && context.profile !== 'comercial') {
      throw new PermissionDeniedError(
        'Apenas o Gestor ou o Comercial pode abrir uma ordem de serviço.',
      )
    }
    if (!input.modality) {
      throw new ValidationError('Selecione a modalidade do atendimento antes de gravar a OS.')
    }
    if (!MODALITY_OPTIONS.includes(input.modality)) {
      throw new ValidationError('Modalidade inválida.')
    }
    if (!input.approvedClient) {
      throw new ValidationError(
        'Aprove os dados do cliente no painel de revisão antes de gravar a OS.',
      )
    }
    if (input.activities && input.activities.length === 0) {
      throw new ValidationError('Selecione ao menos uma atividade a executar.')
    }
    for (const activity of input.activities ?? []) {
      if (!REPORT_ACTIVITY_TYPES.includes(activity as never)) {
        throw new ValidationError(`Atividade inválida: ${activity}.`)
      }
    }
    if (input.activities?.includes('calibração') && !input.product?.trim()) {
      throw new ValidationError('Informe o produto calibrado quando alguma atividade é calibração.')
    }
    if (input.orderNumber && !/^OS\s*\d{1,6}$/i.test(input.orderNumber.trim())) {
      throw new ValidationError(
        'O número da OS deve seguir o formato "OS xxxx" (ex.: OS 3060). Ajuste o campo antes de gravar.',
      )
    }

    // Regras por modalidade: garantia exige ativo, avulsa exige prazo na
    // proposta e contrato exige vínculo com um contrato ativo.
    if (input.modality === 'Garantia' && !input.assetId) {
      throw new ValidationError('Na modalidade Garantia, vincule o ativo objeto do atendimento.')
    }
    if (input.modality === 'Contrato de Serviço' && !input.contractId) {
      throw new ValidationError(
        'Na modalidade Contrato de Serviço, selecione o contrato de serviço.',
      )
    }
    if (AGREED_DEADLINE_MODALITIES.includes(input.modality) && !input.proposalDeadline) {
      throw new ValidationError(
        'Nas modalidades avulsas, informe o prazo combinado com o cliente na proposta.',
      )
    }

    const approved = input.approvedClient
    const client = clientService.findById(approved.clientId)
    const plant =
      approved.plantId && client
        ? clientService.plantsByClient(client.id).find((p) => p.id === approved.plantId)
        : undefined

    const today = todayKey()
    // Prazo por modalidade: Contrato → SLA do contrato (se prevista, a partir
    // de hoje); avulsas → prazo combinado na proposta; Garantia → prazo
    // padrão configurável (pré-preenchido na tela, ajustável). Sem nenhum
    // deles, cai para o prazo operacional padrão de 15 dias.
    let deadlineKey: string
    if (input.modality === 'Contrato de Serviço' && input.contractId) {
      const contract = contractService.getByIdSync(input.contractId)
      const sla = contract
        ? contract.sla.find((entry) => entry.priority === (input.priority ?? 'Média'))
        : undefined
      if (sla) {
        const fromSla = new Date()
        fromSla.setHours(12, 0, 0, 0)
        fromSla.setDate(fromSla.getDate() + Math.ceil(sla.resolutionHours / 24))
        deadlineKey = [
          fromSla.getFullYear(),
          String(fromSla.getMonth() + 1).padStart(2, '0'),
          String(fromSla.getDate()).padStart(2, '0'),
        ].join('-')
      } else {
        deadlineKey = today
      }
    } else if (input.modality === 'Garantia') {
      deadlineKey =
        input.warrantyDeadline?.trim() || deadlineFrom(today, GARANTIA_DEFAULT_DEADLINE_DAYS)
    } else if (input.proposalDeadline) {
      deadlineKey = input.proposalDeadline
    } else {
      // Sem modalidade com prazo próprio: SLA por prioridade da configuração
      // (tela Configurações); fallback de 15 dias quando a config não carrega.
      const dias = (await slaDias(input.priority ?? 'Média')) ?? SLA_PADRAO_DIAS
      deadlineKey = deadlineFrom(today, dias)
    }

    const orders = await loadStoredOrders()
    const orderId = nextOrderNumber(orders).id
    const manualNumber = input.orderNumber?.trim()
    const stored: StoredOrder = {
      pbId: '',
      id: manualNumber || orderId,
      clientId: client?.id ?? '',
      type: input.type,
      status: 'Aberta',
      priority: input.priority ?? 'Média',
      origin: input.origin ?? 'E-mail',
      openedAt: today,
      deadline: deadlineKey,
      modality: input.modality,
      value: input.value ?? 0,
      location: plant
        ? `${plant.city}/${plant.state}`
        : client
          ? `${client.city}/${client.state}`
          : 'Local a definir',
      clientName: approved.clientName,
      clientCnpj: approved.cnpj,
      clientErpCode: approved.erpCode,
      plantId: approved.plantId,
      plantName: approved.plantName,
      plantAddress: approved.plantAddress,
      description: input.description,
      assetId: input.assetId,
      contractId: input.contractId,
      proposalDeadline: input.proposalDeadline,
      activities: input.activities,
      product: input.product?.trim() || undefined,
      internalNotes: `Cliente e planta aprovados no cadastro por ${context.userName}.`,
      validationPending: false,
      history: [
        {
          id: `${orderId}-H1`,
          date: new Date().toISOString(),
          event: 'foi aberta com os dados do cliente aprovados no cadastro',
          author: context.userName,
        },
      ],
    }
    const created = await ordersRemote.create(stored)
    return orderView(created, context)
  },

  /**
   * Abre uma OS a partir de uma proposta comercial.
   * Permitido apenas para o Comercial (nas próprias propostas) e para o Gestor.
   */
  async createFromProposal(proposalId: string, author: string): Promise<ServiceOrder> {
    const context = currentAccessContext()
    if (context.profile !== 'comercial' && context.profile !== 'gestor') {
      throw new PermissionDeniedError(
        'Apenas o Comercial pode abrir ordens de serviço a partir de propostas.',
      )
    }
    const proposal = exampleData.proposals.find((item) => item.id === proposalId)
    if (!proposal) throw new Error('Proposta não encontrada.')
    if (context.profile === 'comercial' && proposal.owner !== context.userName) {
      throw new PermissionDeniedError('Você só pode abrir OS a partir das suas próprias propostas.')
    }
    const client = clientService.findById(proposal.clientId)
    const today = todayKey()
    // SLA por prioridade da configuração (tela Configurações); fallback de
    // 15 dias quando a config não carrega.
    const diasSla = (await slaDias('Média')) ?? SLA_PADRAO_DIAS
    const deadline = deadlineFrom(today, diasSla)
    const orders = await loadStoredOrders()
    const orderId = nextOrderNumber(orders).id
    const stored: StoredOrder = {
      pbId: '',
      id: orderId,
      clientId: proposal.clientId,
      type: inferServiceType(proposal.title),
      modality: 'Serviços Extras',
      proposalDeadline: deadline,
      status: 'Aberta',
      priority: 'Média',
      origin: 'Proposta aceita',
      openedAt: today,
      deadline,
      value: proposal.value,
      location: client ? `${client.city}/${client.state}` : 'Local a definir',
      // Campos da proposta que originou a OS (seção "Proposta" no detalhe).
      proposalId: proposal.id,
      salesperson: proposal.owner,
      contractedScope: proposal.scope,
      plannedHours: proposal.plannedHours,
      plannedTravelHours: proposal.plannedTravelHours,
      description: `OS aberta a partir da proposta ${proposal.id} — ${proposal.title}.`,
      internalNotes: `Aberta a partir da proposta ${proposal.id} pelo Comercial.`,
      additionalItems: [],
      validationPending: false,
      history: [
        {
          id: `${orderId}-H1`,
          date: new Date().toISOString(),
          event: `foi aberta a partir da proposta aceita ${proposal.id}`,
          author,
        },
      ],
    }
    const created = await ordersRemote.create(stored)
    // Alerta ao Líder Técnico: proposta aceita virou OS aberta.
    notifyNewProposalOrder(created.id, proposal.id, author)
    return orderView(created, context)
  },

  /**
   * Registra um item adicional (fora do escopo contratado) na OS, com status
   * pendente de aprovação do Comercial/Gestor. Quem executa (técnico, líder,
   * gestor) solicita; o valor é opcional e só faz sentido para quem enxerga
   * o financeiro.
   */
  async requestAdditionalItem(
    id: string,
    input: { description: string; hours?: number; value?: number },
  ): Promise<ServiceOrder> {
    const context = currentAccessContext()
    const stored = await findVisibleStored(id, context)
    requireOrderMutation(context, stored, 'solicitar itens adicionais em')
    const description = input.description.trim()
    if (!description) {
      throw new ValidationError('Descreva o item adicional solicitado.')
    }
    return mutateStored(id, context, (draft) => {
      const item: AdditionalItem = {
        id: `${id}-AI${(draft.additionalItems?.length ?? 0) + 1}-${Date.now()}`,
        description,
        hours: input.hours && input.hours > 0 ? input.hours : undefined,
        value: input.value !== undefined && input.value > 0 ? input.value : undefined,
        status: 'Pendente de Aprovação',
        requestedBy: context.userName,
        requestedAt: new Date().toISOString(),
      }
      draft.additionalItems = [...(draft.additionalItems ?? []), item]
      appendHistory(draft, `solicitou item adicional: ${description}`, context.userName)
    })
  },

  /**
   * Aprova ou recusa um item adicional pendente. Alçada do Comercial (nas
   * ordens que ele acompanha) e do Gestor; a decisão fica registrada na OS.
   */
  async decideAdditionalItem(
    id: string,
    itemId: string,
    decision: 'Aprovado' | 'Recusado',
    note?: string,
  ): Promise<ServiceOrder> {
    const context = currentAccessContext()
    const stored = await findVisibleStored(id, context)
    if (context.profile !== 'comercial' && context.profile !== 'gestor') {
      throw new PermissionDeniedError(
        'Apenas o Comercial ou o Gestor pode aprovar ou recusar itens adicionais.',
      )
    }
    requireOrderMutation(context, stored, 'decidir sobre itens adicionais de')
    const item = stored.additionalItems?.find((entry) => entry.id === itemId)
    if (!item) throw new Error('Item adicional não encontrado nesta ordem.')
    if (item.status !== 'Pendente de Aprovação') {
      throw new ValidationError('Este item adicional já foi decidido.')
    }
    return mutateStored(id, context, (draft) => {
      const target = draft.additionalItems?.find((entry) => entry.id === itemId)
      if (!target) throw new Error('Item adicional não encontrado nesta ordem.')
      target.status = decision
      target.decisionNote = note?.trim() || undefined
      target.decidedBy = context.userName
      target.decidedAt = new Date().toISOString()
      appendHistory(
        draft,
        `${decision.toLowerCase()} item adicional: ${target.description}`,
        context.userName,
      )
    })
  },

  /**
   * Grava o texto de "causa raiz e solução" (gerado pela IA e revisado pelo
   * técnico) no histórico da OS — UMA gravação, via mutateStored, com o texto
   * confirmado; a IA nunca grava sozinha. Sem valores/custos.
   */
  async saveRootCauseNotes(
    id: string,
    input: { rootCauseText: string; symptom?: string },
  ): Promise<ServiceOrder> {
    const context = currentAccessContext()
    const stored = await findVisibleStored(id, context)
    requireOrderMutation(context, stored, 'salvar causa raiz em')
    const text = input.rootCauseText.trim()
    if (!text) {
      throw new ValidationError('O texto de causa raiz e solução está vazio.')
    }
    const sintoma = input.symptom?.trim()
    return mutateStored(id, context, (draft) => {
      appendHistory(
        draft,
        `registrou causa raiz e solução (IA assistida): ${text}` +
          (sintoma ? ` — sintoma relatado: ${sintoma}` : ''),
        context.userName,
      )
    })
  },

  /**
   * Campos da proposta que originou a OS, já filtrados por perfil NA CAMADA DE
   * SERVIÇO: gestor, comercial e líder veem a seção completa (nº da proposta,
   * nº da OS no M8, vendedor, escopo, horas previstas, deslocamento e valor);
   * técnico e parceiro recebem apenas o escopo contratado — nenhum valor sai
   * daqui. Retorna null quando a OS não tem proposta de origem ou o perfil não
   * pode ver a ordem.
   */
  async getProposalInfo(id: string): Promise<OrderProposalInfo | null> {
    const context = currentAccessContext()
    const order = await findStoredOrder(id)
    if (!order || !order.proposalId || !canViewOrder(context, order)) return null
    const isFieldTeam = context.profile === 'tecnico' || context.profile === 'parceiro'
    const seesValues = (context.access.financial || context.profile === 'lider') && !isFieldTeam
    return {
      proposalNumber: order.proposalId,
      erpOrderNumber: order.erpOrderNumber,
      salesperson: isFieldTeam ? undefined : order.salesperson,
      contractedScope: order.contractedScope,
      plannedHours: seesValues ? order.plannedHours : undefined,
      plannedTravelHours: seesValues ? order.plannedTravelHours : undefined,
      value: seesValues ? order.value : undefined,
    }
  },

  /**
   * Próximo número de OS no formato OS-AAAA-0001 (ano da abertura +
   * sequencial por ano), sem gravar nada — usado para exibir a numeração
   * que a OS terá ao ser gravada (Nova OS e importação).
   */
  async peekNextNumber(): Promise<string> {
    const orders = await loadStoredOrders()
    return nextOrderNumber(orders).id
  },

  /**
   * Prazo padrão da modalidade Garantia: data de hoje + GARANTIA_DEFAULT_
   * DEADLINE_DAYS (constante de configuração do domínio).
   */
  garantiaDefaultDeadline(): string {
    const date = new Date()
    date.setHours(12, 0, 0, 0)
    date.setDate(date.getDate() + GARANTIA_DEFAULT_DEADLINE_DAYS)
    const year = date.getFullYear()
    const month = String(date.getMonth() + 1).padStart(2, '0')
    const day = String(date.getDate()).padStart(2, '0')
    return `${year}-${month}-${day}`
  },

  /**
   * Prazo padrão de garantia em dias — constante editável
   * (GARANTIA_DEFAULT_DEADLINE_DAYS).
   */
  garantiaDeadlineDays(): number {
    return GARANTIA_DEFAULT_DEADLINE_DAYS
  },
}

// Reexportado para quem monta links/filtros de status fora deste módulo.
export { CLOSED_STATUSES, STATUS_CHART_COLORS }
