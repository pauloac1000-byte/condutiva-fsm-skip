import type { ServiceOrder } from '@/data/exampleData'
import { todayKey } from '@/services/serviceUtils'
import { RemoteCollection, type PbRecord } from '@/services/remoteStore'

/**
 * Coleção remota da OS (módulo 6 parte 1). O id público da OS (OS-AAAA-0000)
 * é o campo `numero`; o id do registro PocketBase viaja junto em `pbId` para
 * as gravações (update/create) — as telas continuam usando só o id público.
 * Campos da OS que não têm coluna própria (dados aprovados do cliente, itens
 * adicionais, conferência de entregáveis, peças usadas, relatório etc.) ficam
 * no campo json `extras`.
 */
export interface StoredOrder extends ServiceOrder {
  /** Id do registro PocketBase desta OS (o id público da OS é `id`). */
  pbId: string
}

function str(value: unknown): string | undefined {
  const text = typeof value === 'string' ? value.trim() : ''
  return text ? text : undefined
}

function day(value: unknown): string | undefined {
  const text = typeof value === 'string' ? value.trim() : ''
  return text ? text.slice(0, 10) : undefined
}

function num(value: unknown): number | undefined {
  if (value === null || value === undefined || value === '') return undefined
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : undefined
}

/** Registro PocketBase → OS da aplicação (colunas + extras). */
export function mapOrderRecord(record: PbRecord): StoredOrder {
  const extras = (record.extras ?? {}) as Record<string, unknown>
  return {
    pbId: record.id,
    id: str(record.numero) ?? str(record.seed_ref) ?? record.id,
    clientId: str(record.cliente) ?? '',
    type: (record.tipo as ServiceOrder['type']) ?? 'Laudo Técnico',
    modality: (record.modalidade as ServiceOrder['modality']) || undefined,
    contractId: str(record.contrato),
    proposalDeadline: day(record.prazo_proposta),
    status: (record.status as ServiceOrder['status']) ?? 'Aberta',
    priority: (record.prioridade as ServiceOrder['priority']) ?? 'Média',
    technicianId: str(record.tecnico),
    openedAt: day(record.aberta_em) ?? todayKey(),
    scheduledAt: day(record.agendada_para),
    deadline: day(record.prazo) ?? '',
    concludedAt: day(record.concluida_em),
    value: num(record.valor) ?? 0,
    location: str(record.local) ?? '',
    clientName: str(extras.clientName),
    clientCnpj: str(extras.clientCnpj),
    clientErpCode: str(extras.clientErpCode),
    plantId: str(record.planta) ?? str(extras.plantId),
    plantName: str(extras.plantName),
    plantAddress: str(extras.plantAddress),
    assetId: str(record.ativo) ?? str(extras.assetId),
    activities: extras.activities as ServiceOrder['activities'],
    product: str(extras.product),
    origin: (record.origem as ServiceOrder['origin']) || undefined,
    proposalId: str(extras.proposalId),
    erpOrderNumber: str(record.numero_erp),
    salesperson: str(record.vendedor),
    contractedScope: str(record.escopo_contratado),
    plannedHours: num(record.horas_previstas),
    plannedTravelHours: num(record.horas_deslocamento_previstas),
    additionalItems: extras.additionalItems as ServiceOrder['additionalItems'],
    description: str(record.descricao) ?? '',
    internalNotes: str(record.notas_internas) ?? '',
    validationPending: Boolean(record.validacao_pendente),
    history: Array.isArray(record.historico) ? (record.historico as ServiceOrder['history']) : [],
    deliverables: extras.deliverables as ServiceOrder['deliverables'],
    deliverableItems: extras.deliverableItems as ServiceOrder['deliverableItems'],
    partsUsed: extras.partsUsed as ServiceOrder['partsUsed'],
    workHours: num(extras.workHours),
    checklistDone: extras.checklistDone as ServiceOrder['checklistDone'],
    acceptanceHistory: extras.acceptanceHistory as ServiceOrder['acceptanceHistory'],
    pendencies: extras.pendencies as ServiceOrder['pendencies'],
    serviceReport: extras.serviceReport as ServiceOrder['serviceReport'],
    calibrationReports: extras.calibrationReports as ServiceOrder['calibrationReports'],
    remoteTriage: extras.remoteTriage as ServiceOrder['remoteTriage'],
    review: extras.review as ServiceOrder['review'],
  }
}

/** OS da aplicação → registro PocketBase (colunas + extras). */
export function orderToRecord(order: StoredOrder): Record<string, unknown> {
  return {
    numero: order.id,
    titulo: `${order.type ?? 'Ordem de Serviço'}${order.clientName ? ` — ${order.clientName}` : ''}`,
    tipo: order.type ?? '',
    modalidade: order.modality ?? '',
    status: order.status,
    prioridade: order.priority,
    origem: order.origin ?? '',
    aberta_em: order.openedAt || null,
    agendada_para: order.scheduledAt || null,
    prazo: order.deadline || null,
    concluida_em: order.concludedAt || null,
    valor: order.value ?? 0,
    local: order.location ?? '',
    descricao: order.description ?? '',
    notas_internas: order.internalNotes ?? '',
    prazo_proposta: order.proposalDeadline || null,
    numero_erp: order.erpOrderNumber ?? '',
    vendedor: order.salesperson ?? '',
    escopo_contratado: order.contractedScope ?? '',
    horas_previstas: order.plannedHours ?? 0,
    horas_deslocamento_previstas: order.plannedTravelHours ?? 0,
    validacao_pendente: Boolean(order.validationPending),
    historico: order.history ?? [],
    cliente: order.clientId || '',
    planta: order.plantId || '',
    ativo: order.assetId || '',
    contrato: order.contractId || '',
    tecnico: order.technicianId || '',
    origem_os: '',
    extras: {
      clientName: order.clientName,
      clientCnpj: order.clientCnpj,
      clientErpCode: order.clientErpCode,
      plantName: order.plantName,
      plantAddress: order.plantAddress,
      proposalId: order.proposalId,
      activities: order.activities,
      product: order.product,
      additionalItems: order.additionalItems,
      deliverables: order.deliverables,
      deliverableItems: order.deliverableItems,
      partsUsed: order.partsUsed,
      workHours: order.workHours,
      checklistDone: order.checklistDone,
      acceptanceHistory: order.acceptanceHistory,
      pendencies: order.pendencies,
      serviceReport: order.serviceReport,
      calibrationReports: order.calibrationReports,
      remoteTriage: order.remoteTriage,
      review: order.review,
    },
  }
}

export const ordersRemote = new RemoteCollection<StoredOrder>(
  'ordens_servico',
  mapOrderRecord,
  orderToRecord,
  'condutiva.remote.ordens_servico',
)

/** Linha da coleção ordem_entregaveis: conferência de um entregável da OS. */
export interface EntregavelRow {
  id: string
  /** Id do registro PocketBase da OS. */
  ordem: string
  /** Chave do entregável (relatorio-servico, aceite-cliente, laudo-calibracao…). */
  chave: string
  titulo: string
  concluido: boolean
  conferido_por?: string
  conferido_em?: string
}

function mapEntregavelRecord(record: PbRecord): EntregavelRow {
  return {
    id: record.id,
    ordem: str(record.ordem) ?? '',
    chave: str(record.chave) ?? '',
    titulo: str(record.titulo) ?? '',
    concluido: Boolean(record.concluido),
    conferido_por: str(record.conferido_por),
    conferido_em: str(record.conferido_em),
  }
}

function entregavelToRecord(row: EntregavelRow): Record<string, unknown> {
  return {
    ordem: row.ordem,
    chave: row.chave,
    titulo: row.titulo,
    concluido: row.concluido,
    conferido_por: row.conferido_por ?? '',
    conferido_em: row.conferido_em ?? null,
  }
}

export const entregaveisRemote = new RemoteCollection<EntregavelRow>(
  'ordem_entregaveis',
  mapEntregavelRecord,
  entregavelToRecord,
  'condutiva.remote.ordem_entregaveis',
)
