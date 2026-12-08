/**
 * Quadro de Entregáveis da OS (regra do pedido): relatório de serviço e
 * evidência de aceite do cliente sempre; quando a OS tem calibração, um laudo
 * para cada sensor calibrado vinculado (ex.: entrada e saída do secador).
 * Ciclo de status de cada item: Pendente → Anexado → Validado (ou Devolvido,
 * com justificativa). Também guarda aqui o registro de peças usadas e horas
 * trabalhadas antes do envio para conferência.
 *
 * Quem executa (técnico/parceiro/líder/gestor) anexa e envia para conferência;
 * validar e devolver é alçada de Gestor e Líder Técnico. Nenhum perfil conclui
 * a OS por aqui — a conclusão continua no updateStatus do orderService.
 */
import {
  exampleData,
  type DeliverableItemState,
  type DeliverableItemStatus,
  type ServiceOrder,
  type UsedPartItem,
} from '@/data/exampleData'
import {
  PermissionDeniedError,
  canViewOrder,
  currentAccessContext,
  requireOrderMutation,
  type AccessContext,
} from '@/services/accessControl'
import { ValidationError } from '@/services/clientService'
import { consumePartsForOrder } from '@/services/inventoryService'
import { cloneValue, simulateLatency } from '@/services/serviceUtils'

export type { DeliverableItemStatus, DeliverableItemState, UsedPartItem }

/** Rótulos fixos dos entregáveis base (sempre exigidos). */
export const BASE_DELIVERABLE_ITEMS = [
  { id: 'relatorio', label: 'Relatório de serviço' },
  { id: 'aceite', label: 'Evidência de aceite do cliente' },
] as const

/** A OS exige calibração? (atividade marcada ou produto calibrado informado) */
export function orderNeedsCalibration(order: ServiceOrder): boolean {
  return (
    order.activities?.includes('calibração') === true || Boolean(order.product?.trim()) || false
  )
}

/**
 * Sensores calibrados vinculados à OS: os sensores de umidade ligados ao
 * controlador da OS (ou o próprio sensor quando a OS é dele). O rótulo usa o
 * ponto de instalação (ex.: "Entrada do secador"); sem ponto, modelo + série.
 */
export function calibratedSensorsFor(order: ServiceOrder): Array<{ id: string; label: string }> {
  if (!orderNeedsCalibration(order)) return []
  const all = exampleData.assets
  const orderAsset = order.assetId ? all.find((asset) => asset.id === order.assetId) : undefined
  let sensors = all.filter(
    (asset) => asset.type === 'Sensor de Umidade' && asset.controllerId === order.assetId,
  )
  if (orderAsset?.type === 'Sensor de Umidade') {
    sensors = [orderAsset, ...sensors.filter((asset) => asset.id !== orderAsset.id)]
  }
  const fromSensors = sensors.map((sensor) => ({
    id: `laudo:${sensor.id}`,
    label: sensor.installationPoint?.trim()
      ? `Laudo de calibração — ${sensor.installationPoint.trim()}`
      : `Laudo de calibração — ${sensor.model} (${sensor.serialNumber})`,
  }))
  if (fromSensors.length > 0) return fromSensors
  // Calibração sem sensor vinculado: um laudo genérico, para não furar a regra.
  return [{ id: 'laudo:geral', label: 'Laudo de calibração' }]
}

/** Item do quadro de entregáveis pronto para a interface. */
export interface DeliverableItemView {
  id: string
  label: string
  status: DeliverableItemStatus
  attachedBy?: string
  attachedAt?: string
  validatedBy?: string
  validatedAt?: string
  /** Justificativa da devolução (exibida em vermelho para o técnico). */
  returnReason?: string
  returnedBy?: string
  returnedAt?: string
}

/** Quadro de entregáveis desta OS, mesclando estado persistido + exigidos. */
export function deliverableItemsFor(order: ServiceOrder): DeliverableItemView[] {
  const stored = order.deliverableItems ?? {}
  const required = [
    ...BASE_DELIVERABLE_ITEMS.map((item) => ({ id: item.id, label: item.label })),
    ...calibratedSensorsFor(order),
  ]
  return required.map((item) => ({
    id: item.id,
    label: item.label,
    status: stored[item.id]?.status ?? 'Pendente',
    attachedBy: stored[item.id]?.attachedBy,
    attachedAt: stored[item.id]?.attachedAt,
    validatedBy: stored[item.id]?.validatedBy,
    validatedAt: stored[item.id]?.validatedAt,
    returnReason: stored[item.id]?.returnReason,
    returnedBy: stored[item.id]?.returnedBy,
    returnedAt: stored[item.id]?.returnedAt,
  }))
}

/** Rótulos dos entregáveis que ainda NÃO estão anexados ou validados. */
export function missingDeliverableLabels(order: ServiceOrder): string[] {
  return deliverableItemsFor(order)
    .filter((item) => item.status !== 'Anexado' && item.status !== 'Validado')
    .map((item) => (item.status === 'Devolvido' ? `${item.label} (devolvido)` : item.label))
}

/** Peças/horas registradas e entregáveis anexados: pronto para conferência? */
export function executionReviewReadiness(order: ServiceOrder): {
  ready: boolean
  missing: string[]
} {
  const missing = [...missingDeliverableLabels(order)]
  // Checklist: a execução precisa ter ao menos o checklist do tipo concluído.
  if (!order.checklistDone || order.checklistDone.length === 0) {
    missing.push('Checklist do tipo de serviço concluído')
  }
  return { ready: missing.length === 0, missing }
}

function findOrder(id: string, context: AccessContext): ServiceOrder {
  const order = exampleData.orders.find((item) => item.id === id)
  if (!order) throw new Error('Ordem de serviço não encontrada.')
  if (!canViewOrder(context, order)) {
    throw new PermissionDeniedError('Esta ordem de serviço não está disponível para o seu perfil.')
  }
  return order
}

function appendHistory(order: ServiceOrder, event: string, author: string): void {
  order.history.push({
    id: `${order.id}-H${Date.now()}`,
    date: new Date().toISOString(),
    event,
    author,
  })
}

function itemState(order: ServiceOrder, itemId: string): DeliverableItemState {
  const items = (order.deliverableItems ??= {})
  return (items[itemId] ??= { status: 'Pendente' })
}

function requireValidationRole(context: AccessContext): void {
  if (context.profile !== 'gestor' && context.profile !== 'lider') {
    throw new PermissionDeniedError(
      'Apenas o Gestor ou o Líder Técnico pode validar ou devolver entregáveis.',
    )
  }
}

export interface ExecutionLogInput {
  /** Peças usadas na execução (texto livre + quantidade). */
  partsUsed?: UsedPartItem[]
  /** Horas trabalhadas (número decimal, maior que zero). */
  workHours?: number
}

export const orderDeliverablesService = {
  /** Quadro de entregáveis da OS (visível para qualquer perfil que vê a OS). */
  async listItems(orderId: string): Promise<DeliverableItemView[]> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    return cloneValue(deliverableItemsFor(order))
  },

  /**
   * Anexa um entregável (evidência anexada): Pendente/Devolvido → Anexado,
   * com autor e data. Devolvido volta a ser Anexado após a correção.
   */
  async attachItem(orderId: string, itemId: string, fileName: string): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    requireOrderMutation(context, order, 'anexar entregáveis em')
    const items = deliverableItemsFor(order)
    const known = items.find((item) => item.id === itemId)
    if (!known) throw new ValidationError('Entregável desconhecido nesta ordem.')
    if (known.status === 'Validado') {
      throw new ValidationError('Este entregável já foi validado pelo Gestor/Líder.')
    }
    const state = itemState(order, itemId)
    state.status = 'Anexado'
    state.attachedBy = context.userName
    state.attachedAt = new Date().toISOString()
    state.returnReason = undefined
    state.returnedBy = undefined
    state.returnedAt = undefined
    const evidence = fileName?.trim() ? ` (evidência: ${fileName.trim()})` : ''
    appendHistory(order, `anexou o entregável "${known.label}"${evidence}`, context.userName)
    return cloneValue(order)
  },

  /** Valida um entregável anexado. Alçada do Gestor/Líder Técnico. */
  async validateItem(orderId: string, itemId: string): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    requireOrderMutation(context, order, 'validar entregáveis de')
    requireValidationRole(context)
    const items = deliverableItemsFor(order)
    const known = items.find((item) => item.id === itemId)
    if (!known) throw new ValidationError('Entregável desconhecido nesta ordem.')
    if (known.status !== 'Anexado') {
      throw new ValidationError('Só é possível validar um entregável que esteja anexado.')
    }
    const state = itemState(order, itemId)
    state.status = 'Validado'
    state.validatedBy = context.userName
    state.validatedAt = new Date().toISOString()
    appendHistory(order, `validou o entregável "${known.label}"`, context.userName)
    return cloneValue(order)
  },

  /**
   * Devolve um entregável com justificativa (o técnico vê o motivo em
   * vermelho). Alçada do Gestor/Líder Técnico; a OS volta para
   * "Devolvida para correção" quando estava em conferência.
   */
  async returnItem(orderId: string, itemId: string, reason: string): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    requireOrderMutation(context, order, 'devolver entregáveis de')
    requireValidationRole(context)
    const items = deliverableItemsFor(order)
    const known = items.find((item) => item.id === itemId)
    if (!known) throw new ValidationError('Entregável desconhecido nesta ordem.')
    if (known.status === 'Pendente') {
      throw new ValidationError('Nada a devolver: este entregável ainda não foi anexado.')
    }
    const trimmed = reason.trim()
    if (!trimmed) {
      throw new ValidationError('Informe a justificativa da devolução.')
    }
    const state = itemState(order, itemId)
    state.status = 'Devolvido'
    state.returnReason = trimmed
    state.returnedBy = context.userName
    state.returnedAt = new Date().toISOString()
    if (order.status === 'Em conferência') {
      order.status = 'Devolvida para correção'
    }
    appendHistory(order, `devolveu o entregável "${known.label}": ${trimmed}`, context.userName)
    return cloneValue(order)
  },

  /**
   * Registra peças usadas e horas trabalhadas ANTES do envio para conferência.
   * Quem executa (permissão de mutação da OS) registra; horas são decimais.
   */
  async saveExecutionLog(orderId: string, input: ExecutionLogInput): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    requireOrderMutation(context, order, 'registrar peças e horas em')
    if (input.workHours !== undefined) {
      if (!Number.isFinite(input.workHours) || input.workHours <= 0) {
        throw new ValidationError('Horas trabalhadas devem ser um número maior que zero.')
      }
      order.workHours = input.workHours
    }
    if (input.partsUsed !== undefined) {
      const parts = input.partsUsed
        .map((part) => ({ ...part, name: part.name.trim() }))
        .filter((part) => part.name !== '')
      const seen = new Set(parts.map((part) => part.name.toLowerCase()))
      if (seen.size !== parts.length) {
        throw new ValidationError('Há peças repetidas na lista de peças usadas.')
      }
      for (const part of parts) {
        if (!Number.isFinite(part.quantity) || part.quantity <= 0) {
          throw new ValidationError(`Quantidade inválida para a peça "${part.name}".`)
        }
      }
      order.partsUsed = parts.map((part, index) => ({
        ...part,
        id: part.id || `${orderId}-P${index + 1}-${Date.now()}`,
      }))
      // Baixa automática no estoque (bastidores): peças reconhecidas saem do
      // veículo do técnico da OS (ou do almoxarifado Paulínia, sem técnico).
      // Nunca lança — falha de estoque não pode travar o registro da execução.
      try {
        await consumePartsForOrder({
          orderId,
          technicianId: order.technicianId,
          parts: order.partsUsed,
          author: context.userName,
        })
      } catch {
        // Estoque indisponível: o registro de peças segue válido.
      }
    }
    appendHistory(
      order,
      `registrou a execução: ${order.partsUsed?.length ?? 0} peça(s) usada(s)` +
        (order.workHours !== undefined ? `, ${order.workHours} h trabalhadas` : ''),
      context.userName,
    )
    return cloneValue(order)
  },

  /**
   * Registra um passo do checklist executado na OS (order.checklistDone).
   * Usado pela sincronização offline: o passo marcado no aparelho entra na
   * lista de passos concluídos da OS quando chega ao servidor.
   */
  async recordChecklistStep(orderId: string, stepId: string): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    requireOrderMutation(context, order, 'registrar o checklist de')
    const trimmed = stepId.trim()
    if (!trimmed) throw new ValidationError('Passo do checklist inválido.')
    const done = (order.checklistDone ??= [])
    if (!done.includes(trimmed)) {
      done.push(trimmed)
      appendHistory(order, `concluiu o passo "${trimmed}" do checklist`, context.userName)
    }
    return cloneValue(order)
  },

  /**
   * Envia a OS para conferência: exige checklist completo e TODOS os
   * entregáveis anexados (ou validados). Faltando algo, lança ValidationError
   * com a lista do que falta — a interface mostra em vermelho.
   */
  async submitForReview(orderId: string): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    requireOrderMutation(context, order, 'enviar para conferência a')
    const readiness = executionReviewReadiness(order)
    if (!readiness.ready) {
      throw new ValidationError(
        `Não é possível enviar para conferência. Faltando: ${readiness.missing.join('; ')}.`,
      )
    }
    order.status = 'Em conferência'
    order.validationPending = true
    appendHistory(
      order,
      'enviou a OS para conferência: checklist completo e entregáveis anexados',
      context.userName,
    )
    return cloneValue(order)
  },
}
