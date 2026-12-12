/**
 * Quadro de Entregáveis da OS (regra do pedido): relatório de serviço e
 * evidência de aceite do cliente sempre; quando a OS tem calibração, um laudo
 * para cada sensor calibrado vinculado (ex.: entrada e saída do secador).
 * Ciclo de status de cada item: Pendente → Anexado → Validado (ou Devolvido,
 * com justificativa). Também guarda aqui o registro de peças usadas e horas
 * trabalhadas antes do envio para conferência.
 *
 * Persistência (Item 1 do fechamento): cada conferência grava na coleção
 * ordem_entregaveis do PocketBase (reviewRemote — status, autor e datas de
 * anexo, conferência e devolução) e espelha o estado em extras.deliverableItems
 * da própria OS (coleção ordens_servico), como as telas já liam. A leitura
 * mescla as linhas do banco (fonte da verdade) com o espelho legado.
 *
 * Quem executa (técnico/parceiro/líder/gestor) anexa e envia para conferência;
 * validar e devolver é alçada de Gestor e Líder Técnico. Nenhum perfil conclui
 * a OS por aqui — a conclusão continua no updateStatus do orderService.
 */
import type {
  DeliverableItemState,
  DeliverableItemStatus,
  ServiceOrder,
  UsedPartItem,
} from '@/data/exampleData'
import {
  PermissionDeniedError,
  canViewOrder,
  currentAccessContext,
  requireOrderMutation,
} from '@/services/accessControl'
import { ValidationError } from '@/services/clientService'
import { consumePartsForOrder } from '@/services/inventoryService'
import { assetService } from '@/services/assetService'
import { findStoredOrder, mutateStored } from '@/services/orderService'
import type { StoredOrder } from '@/services/orderRemote'
import {
  cachedEntregaveisFor,
  hydrateEntregaveis,
  persistEntregavel,
} from '@/services/reviewRemote'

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
  const all = assetService.listForClientSync({})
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

/**
 * Quadro de entregáveis desta OS, mesclando o estado do banco (linhas de
 * ordem_entregaveis em cache, quando a OS tem pbId) com o espelho legado em
 * extras.deliverableItems — e com os entregáveis exigidos por esta OS.
 */
export function deliverableItemsFor(order: ServiceOrder): DeliverableItemView[] {
  const stored = order.deliverableItems ?? {}
  const pbId = (order as { pbId?: string }).pbId
  const remote = pbId ? cachedEntregaveisFor(pbId) : new Map()
  const required = [
    ...BASE_DELIVERABLE_ITEMS.map((item) => ({ id: item.id, label: item.label })),
    ...calibratedSensorsFor(order),
  ]
  return required.map((item) => {
    const row = remote.get(item.id)
    if (row) {
      // Linha do banco (fonte da verdade) quando existe.
      return {
        id: item.id,
        label: item.label,
        status: (row.status as DeliverableItemStatus | undefined) ?? 'Pendente',
        attachedBy: row.anexadoPor ?? stored[item.id]?.attachedBy,
        attachedAt: row.anexadoAt ?? stored[item.id]?.attachedAt,
        validatedBy: row.conferidoPor ?? stored[item.id]?.validatedBy,
        validatedAt: row.conferidoAt ?? stored[item.id]?.validatedAt,
        returnReason: row.motivoDevolucao ?? stored[item.id]?.returnReason,
        returnedBy: row.devolvidoPor ?? stored[item.id]?.returnedBy,
        returnedAt: row.devolvidoAt ?? stored[item.id]?.returnedAt,
      }
    }
    const local = stored[item.id]
    return {
      id: item.id,
      label: item.label,
      status: local?.status ?? 'Pendente',
      attachedBy: local?.attachedBy,
      attachedAt: local?.attachedAt,
      validatedBy: local?.validatedBy,
      validatedAt: local?.validatedAt,
      returnReason: local?.returnReason,
      returnedBy: local?.returnedBy,
      returnedAt: local?.returnedAt,
    }
  })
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

async function requireStored(orderId: string): Promise<StoredOrder> {
  const stored = await findStoredOrder(orderId)
  if (!stored) throw new Error('Ordem de serviço não encontrada.')
  return stored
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

function requireValidationRole(context: ReturnType<typeof currentAccessContext>): void {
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
    const context = currentAccessContext()
    const stored = await requireStored(orderId)
    if (!canViewOrder(context, stored)) {
      throw new PermissionDeniedError(
        'Esta ordem de serviço não está disponível para o seu perfil.',
      )
    }
    await hydrateEntregaveis(stored.pbId)
    return deliverableItemsFor(stored)
  },

  /**
   * Anexa um entregável (evidência anexada): Pendente/Devolvido → Anexado,
   * com autor e data. Devolvido volta a ser Anexado após a correção.
   * Grava na coleção ordem_entregaveis e espelha na OS.
   */
  async attachItem(orderId: string, itemId: string, fileName: string): Promise<ServiceOrder> {
    const context = currentAccessContext()
    const stored = await requireStored(orderId)
    requireOrderMutation(context, stored, 'anexar entregáveis em')
    await hydrateEntregaveis(stored.pbId)
    const items = deliverableItemsFor(stored)
    const known = items.find((item) => item.id === itemId)
    if (!known) throw new ValidationError('Entregável desconhecido nesta ordem.')
    if (known.status === 'Validado') {
      throw new ValidationError('Este entregável já foi validado pelo Gestor/Líder.')
    }
    const at = new Date().toISOString()
    await persistEntregavel(stored.pbId, {
      chave: itemId,
      titulo: known.label,
      status: 'Anexado',
      anexadoPor: context.userName,
      anexadoAt: at,
      motivoDevolucao: '',
      devolvidoPor: '',
      devolvidoAt: '',
    })
    const evidence = fileName?.trim() ? ` (evidência: ${fileName.trim()})` : ''
    return mutateStored(orderId, context, (draft) => {
      const state = itemState(draft, itemId)
      state.status = 'Anexado'
      state.attachedBy = context.userName
      state.attachedAt = at
      state.returnReason = undefined
      state.returnedBy = undefined
      state.returnedAt = undefined
      appendHistory(draft, `anexou o entregável "${known.label}"${evidence}`, context.userName)
    })
  },

  /** Valida um entregável anexado. Alçada do Gestor/Líder Técnico. */
  async validateItem(orderId: string, itemId: string): Promise<ServiceOrder> {
    const context = currentAccessContext()
    const stored = await requireStored(orderId)
    requireOrderMutation(context, stored, 'validar entregáveis de')
    requireValidationRole(context)
    await hydrateEntregaveis(stored.pbId)
    const items = deliverableItemsFor(stored)
    const known = items.find((item) => item.id === itemId)
    if (!known) throw new ValidationError('Entregável desconhecido nesta ordem.')
    if (known.status !== 'Anexado') {
      throw new ValidationError('Só é possível validar um entregável que esteja anexado.')
    }
    const at = new Date().toISOString()
    await persistEntregavel(stored.pbId, {
      chave: itemId,
      titulo: known.label,
      status: 'Validado',
      conferidoPor: context.userName,
      conferidoAt: at,
      motivoDevolucao: '',
      devolvidoPor: '',
      devolvidoAt: '',
    })
    return mutateStored(orderId, context, (draft) => {
      const state = itemState(draft, itemId)
      state.status = 'Validado'
      state.validatedBy = context.userName
      state.validatedAt = at
      appendHistory(draft, `validou o entregável "${known.label}"`, context.userName)
    })
  },

  /**
   * Devolve um entregável com justificativa (o técnico vê o motivo em
   * vermelho). Alçada do Gestor/Líder Técnico; a OS volta para
   * "Em execução" com a justificativa mantida no item devolvido.
   */
  async returnItem(orderId: string, itemId: string, reason: string): Promise<ServiceOrder> {
    const context = currentAccessContext()
    const stored = await requireStored(orderId)
    requireOrderMutation(context, stored, 'devolver entregáveis de')
    requireValidationRole(context)
    await hydrateEntregaveis(stored.pbId)
    const items = deliverableItemsFor(stored)
    const known = items.find((item) => item.id === itemId)
    if (!known) throw new ValidationError('Entregável desconhecido nesta ordem.')
    if (known.status === 'Pendente') {
      throw new ValidationError('Nada a devolver: este entregável ainda não foi anexado.')
    }
    const trimmed = reason.trim()
    if (!trimmed) {
      throw new ValidationError('Informe a justificativa da devolução.')
    }
    const at = new Date().toISOString()
    await persistEntregavel(stored.pbId, {
      chave: itemId,
      titulo: known.label,
      status: 'Devolvido',
      motivoDevolucao: trimmed,
      devolvidoPor: context.userName,
      devolvidoAt: at,
    })
    return mutateStored(orderId, context, (draft) => {
      const state = itemState(draft, itemId)
      state.status = 'Devolvido'
      state.returnReason = trimmed
      state.returnedBy = context.userName
      state.returnedAt = at
      if (draft.status === 'Concluída' && draft.validationPending) {
        draft.status = 'Em execução'
        draft.concludedAt = undefined
      }
      appendHistory(draft, `devolveu o entregável "${known.label}": ${trimmed}`, context.userName)
    })
  },

  /**
   * Registra peças usadas e horas trabalhadas ANTES do envio para conferência.
   * Quem executa (permissão de mutação da OS) registra; horas são decimais.
   */
  async saveExecutionLog(orderId: string, input: ExecutionLogInput): Promise<ServiceOrder> {
    const context = currentAccessContext()
    const stored = await requireStored(orderId)
    requireOrderMutation(context, stored, 'registrar peças e horas em')
    if (input.workHours !== undefined) {
      if (!Number.isFinite(input.workHours) || input.workHours <= 0) {
        throw new ValidationError('Horas trabalhadas devem ser um número maior que zero.')
      }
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
    }
    let partsToConsume: UsedPartItem[] | undefined
    const updated = await mutateStored(orderId, context, (draft) => {
      if (input.workHours !== undefined) draft.workHours = input.workHours
      if (input.partsUsed !== undefined) {
        draft.partsUsed = input.partsUsed
          .map((part) => ({ ...part, name: part.name.trim() }))
          .filter((part) => part.name !== '')
          .map((part, index) => ({
            ...part,
            id: part.id || `${orderId}-P${index + 1}-${Date.now()}`,
          }))
        partsToConsume = draft.partsUsed
      }
      appendHistory(
        draft,
        `registrou a execução: ${draft.partsUsed?.length ?? 0} peça(s) usada(s)` +
          (draft.workHours !== undefined ? `, ${draft.workHours} h trabalhadas` : ''),
        context.userName,
      )
    })
    // Baixa automática no estoque (bastidores): peças reconhecidas saem do
    // veículo do técnico da OS (ou do almoxarifado Paulínia, sem técnico).
    // Nunca lança — falha de estoque não pode travar o registro da execução.
    if (partsToConsume) {
      try {
        await consumePartsForOrder({
          orderId,
          technicianId: stored.technicianId,
          parts: partsToConsume,
          author: context.userName,
        })
      } catch {
        // Estoque indisponível: o registro de peças segue válido.
      }
    }
    return updated
  },

  /**
   * Registra um passo do checklist executado na OS (order.checklistDone).
   * Usado pela sincronização offline: o passo marcado no aparelho entra na
   * lista de passos concluídos da OS quando chega ao servidor.
   */
  async recordChecklistStep(orderId: string, stepId: string): Promise<ServiceOrder> {
    const context = currentAccessContext()
    const stored = await requireStored(orderId)
    requireOrderMutation(context, stored, 'registrar o checklist de')
    const trimmed = stepId.trim()
    if (!trimmed) throw new ValidationError('Passo do checklist inválido.')
    return mutateStored(orderId, context, (draft) => {
      const done = (draft.checklistDone ??= [])
      if (!done.includes(trimmed)) {
        done.push(trimmed)
        appendHistory(draft, `concluiu o passo "${trimmed}" do checklist`, context.userName)
      }
    })
  },

  /**
   * Envia para conferência: exige checklist completo e TODOS os entregáveis
   * anexados (ou validados). A OS passa a "Concluída" com validationPending
   * (selo "Validada" quando o Gestor/Líder termina a conferência). Faltando
   * algo, lança ValidationError com a lista do que falta — a interface mostra
   * em vermelho.
   */
  async submitForReview(orderId: string): Promise<ServiceOrder> {
    const context = currentAccessContext()
    const stored = await requireStored(orderId)
    requireOrderMutation(context, stored, 'enviar para conferência a')
    await hydrateEntregaveis(stored.pbId)
    const readiness = executionReviewReadiness(stored)
    if (!readiness.ready) {
      throw new ValidationError(
        `Não é possível enviar para conferência. Faltando: ${readiness.missing.join('; ')}.`,
      )
    }
    return mutateStored(orderId, context, (draft) => {
      draft.status = 'Concluída'
      draft.validationPending = true
      appendHistory(
        draft,
        'enviou a OS para conferência: checklist completo e entregáveis anexados',
        context.userName,
      )
    })
  },
}
