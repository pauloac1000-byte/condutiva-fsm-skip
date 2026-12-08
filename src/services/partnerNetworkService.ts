import { exampleData } from '@/data/exampleData'
import { cloneValue, simulateLatency, todayKey } from '@/services/serviceUtils'
import {
  APPROVAL_WARNING,
  BR_UFS,
  DOCUMENT_KINDS,
  EQUIPMENT_TYPES,
  REQUIRED_CERTIFICATION_TYPES,
  REQUIRED_DOCUMENT_KINDS,
  TRAIL_STEPS_BY_EQUIPMENT,
  UF_LABEL,
  type EquipmentType,
} from './partnerNetworkData'

/**
 * Rede de parceiros (padrão offline/localStorage do projeto): funil de entrada
 * indicado → documentação → treinamento → OS piloto → aprovado, com documentos
 * e certificações com validade, trilha de treinamento por tipo de equipamento
 * e mapa de cobertura por estado. A aprovação exige documentos e certificações
 * obrigatórios válidos e trilha concluída; só parceiro aprovado recebe oferta
 * de OS (trava aplicada no partnerOfferService).
 */

const STORAGE_KEY = 'condutiva-fsm-partner-network'
const WARNING_DAYS = 30

export type PartnerStage = 'indicado' | 'documentacao' | 'treinamento' | 'piloto' | 'aprovado'

export interface PartnerDocument {
  id: string
  kind: string
  number: string
  /** Validade, formato AAAA-MM-DD. */
  expiresAt: string
}

export interface PartnerCertification {
  id: string
  type: string
  /** Validade, formato AAAA-MM-DD. */
  expiresAt: string
}

/** Uma etapa da trilha = um curso de um tipo de equipamento. */
export interface PartnerTrailStep {
  id: string
  equipment: EquipmentType
  course: string
  done: boolean
  doneAt?: string
}

export interface PartnerHistoryEntry {
  date: string
  from: PartnerStage | 'entrada'
  to: PartnerStage
  author: string
  note?: string
}

export interface PartnerInput {
  name: string
  company: string
  email: string
  phone: string
  baseCity: string
  /** UFs de atuação informadas pelo parceiro. */
  states: string[]
  documents: PartnerDocument[]
  certifications: PartnerCertification[]
}

/** Registro interno do funil — independente do cadastro da Equipe. */
export interface Partner extends PartnerInput {
  id: string
  stage: PartnerStage
  trail: PartnerTrailStep[]
  history: PartnerHistoryEntry[]
  createdAt: string
}

export interface ExpiryStatus {
  id: string
  label: string
  expiresAt: string
  state: 'ok' | 'vencendo' | 'vencida'
}

export interface PartnerWithStatus extends Partner {
  documentStatus: ExpiryStatus[]
  certificationStatus: ExpiryStatus[]
  trailProgress: { done: number; total: number }
  approvalBlockers: string[]
  canApprove: boolean
}

export interface CoverageItem {
  uf: string
  label: string
  approved: number
  pipeline: number
}

export const PARTNER_STAGES: PartnerStage[] = [
  'indicado',
  'documentacao',
  'treinamento',
  'piloto',
  'aprovado',
]

export const PARTNER_STAGE_LABEL: Record<PartnerStage, string> = {
  indicado: 'Indicado',
  documentacao: 'Documentação',
  treinamento: 'Treinamento',
  piloto: 'OS piloto',
  aprovado: 'Aprovado',
}

export const PARTNER_STAGE_HELP: Record<PartnerStage, string> = {
  indicado: 'Indicação recebida — aguardando contato inicial do Comercial.',
  documentacao: 'Reunindo documentos e certificações obrigatórias.',
  treinamento: 'Concluindo a trilha de treinamento por tipo de equipamento.',
  piloto: 'Primeira OS acompanhada pelo Líder Técnico.',
  aprovado: 'Apto a receber OS via oferta do Líder Técnico.',
}

function restorePersisted(): Partner[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    return Array.isArray(parsed) ? (parsed as Partner[]) : []
  } catch {
    return []
  }
}

function persist(next: Partner[]): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  } catch {
    // Sem persistência local, a rede vive só nesta sessão.
  }
}

let partners: Partner[] = restorePersisted()

function daysUntil(dateKey: string): number {
  const today = new Date(`${todayKey()}T00:00:00`)
  const target = new Date(`${dateKey}T00:00:00`)
  return Math.round((target.getTime() - today.getTime()) / 86400000)
}

export function expiryState(dateKey: string): ExpiryStatus['state'] {
  const days = daysUntil(dateKey)
  if (Number.isNaN(days)) return 'ok'
  if (days < 0) return 'vencida'
  if (days <= WARNING_DAYS) return 'vencendo'
  return 'ok'
}

function docStatuses(partner: Partner): ExpiryStatus[] {
  return partner.documents.map((doc) => ({
    id: doc.id,
    label: doc.kind,
    expiresAt: doc.expiresAt,
    state: expiryState(doc.expiresAt),
  }))
}

function certStatuses(partner: Partner): ExpiryStatus[] {
  return partner.certifications.map((cert) => ({
    id: cert.id,
    label: cert.type,
    expiresAt: cert.expiresAt,
    state: expiryState(cert.expiresAt),
  }))
}

function trailProgress(partner: Partner): { done: number; total: number } {
  return {
    done: partner.trail.filter((step) => step.done).length,
    total: partner.trail.length,
  }
}

/** Pendências que impedem a aprovação (documentos, certificações e trilha). */
export function approvalBlockersFor(partner: Partner): string[] {
  const blockers: string[] = []
  const missingDocs = REQUIRED_DOCUMENT_KINDS.filter(
    (kind) => !partner.documents.some((doc) => doc.kind === kind),
  )
  if (missingDocs.length > 0) {
    blockers.push(`documentos obrigatórios ausentes: ${missingDocs.join(', ')}`)
  }
  const expiredDocs = partner.documents.filter(
    (doc) => REQUIRED_DOCUMENT_KINDS.includes(doc.kind) && expiryState(doc.expiresAt) === 'vencida',
  )
  if (expiredDocs.length > 0) {
    blockers.push(`documentos vencidos: ${expiredDocs.map((doc) => doc.kind).join(', ')}`)
  }
  const missingCerts = REQUIRED_CERTIFICATION_TYPES.filter(
    (type) =>
      !partner.certifications.some(
        (cert) => cert.type === type && expiryState(cert.expiresAt) !== 'vencida',
      ),
  )
  if (missingCerts.length > 0) {
    blockers.push(`certificações obrigatórias ausentes ou vencidas: ${missingCerts.join(', ')}`)
  }
  const pendingTrail = partner.trail.filter((step) => !step.done)
  if (pendingTrail.length > 0) {
    blockers.push(`trilha de treinamento incompleta: ${pendingTrail.length} etapa(s) pendente(s)`)
  }
  return blockers
}

function withStatus(partner: Partner): PartnerWithStatus {
  const approvalBlockers = approvalBlockersFor(partner)
  return {
    ...partner,
    documentStatus: docStatuses(partner),
    certificationStatus: certStatuses(partner),
    trailProgress: trailProgress(partner),
    approvalBlockers,
    canApprove: approvalBlockers.length === 0,
  }
}

function requireId(id: string): Partner {
  const partner = partners.find((item) => item.id === id)
  if (!partner) throw new Error('Parceiro não encontrado na rede de parceiros.')
  return partner
}

function validateInput(input: PartnerInput): void {
  if (!input.name?.trim()) throw new Error('Informe o nome do parceiro.')
  if (!input.company?.trim()) throw new Error('Informe a empresa do parceiro.')
  if (!input.email?.trim() || !input.email.includes('@'))
    throw new Error('Informe um e-mail válido para o parceiro.')
  if (!input.states?.length) throw new Error('Selecione pelo menos um estado de atuação.')
  const invalidUf = input.states.filter((uf) => !BR_UFS.includes(uf as (typeof BR_UFS)[number]))
  if (invalidUf.length > 0) throw new Error(`Estado inválido: ${invalidUf.join(', ')}.`)
  input.documents.forEach((doc) => {
    if (!doc.kind) throw new Error('Informe o tipo de cada documento.')
    if (!doc.expiresAt) throw new Error(`Informe a validade do documento ${doc.kind}.`)
  })
  input.certifications.forEach((cert) => {
    if (!cert.type) throw new Error('Informe o tipo de cada certificação.')
    if (!cert.expiresAt) throw new Error(`Informe a validade da certificação ${cert.type}.`)
  })
}

/** Trilha inicial: todos os cursos de todos os tipos de equipamento. */
function buildTrail(): PartnerTrailStep[] {
  const steps: PartnerTrailStep[] = []
  EQUIPMENT_TYPES.forEach((equipment) => {
    TRAIL_STEPS_BY_EQUIPMENT[equipment].forEach((course) => {
      steps.push({ id: `trail-${equipment}-${course}`, equipment, course, done: false })
    })
  })
  return steps
}

function nextId(): string {
  const max = partners.reduce((acc, item) => {
    const num = Number(item.id.replace('pn-', ''))
    return Number.isFinite(num) ? Math.max(acc, num) : acc
  }, 0)
  return `pn-${max + 1}`
}

export const partnerNetworkService = {
  async list(): Promise<PartnerWithStatus[]> {
    await simulateLatency()
    return cloneValue(partners.map(withStatus))
  },

  async get(id: string): Promise<PartnerWithStatus> {
    await simulateLatency()
    return cloneValue(withStatus(requireId(id)))
  },

  async create(input: PartnerInput, author: string): Promise<PartnerWithStatus> {
    await simulateLatency()
    validateInput(input)
    const partner: Partner = {
      ...cloneValue(input),
      name: input.name.trim(),
      company: input.company.trim(),
      email: input.email.trim(),
      trail: buildTrail(),
      id: nextId(),
      stage: 'indicado',
      history: [
        {
          date: new Date().toISOString(),
          from: 'entrada',
          to: 'indicado',
          author,
          note: 'Parceiro indicado cadastrado no funil.',
        },
      ],
      createdAt: new Date().toISOString(),
    }
    partners = [partner, ...partners]
    persist(partners)
    return cloneValue(withStatus(partner))
  },

  async update(id: string, input: PartnerInput, author: string): Promise<PartnerWithStatus> {
    await simulateLatency()
    const partner = requireId(id)
    validateInput(input)
    partner.name = input.name.trim()
    partner.company = input.company.trim()
    partner.email = input.email.trim()
    partner.phone = input.phone
    partner.baseCity = input.baseCity
    partner.states = [...input.states]
    partner.documents = cloneValue(input.documents)
    partner.certifications = cloneValue(input.certifications)
    partner.history.unshift({
      date: new Date().toISOString(),
      from: partner.stage,
      to: partner.stage,
      author,
      note: 'Cadastro atualizado (dados, documentos e certificações).',
    })
    persist(partners)
    return cloneValue(withStatus(partner))
  },

  /**
   * Avança ou retrocede a etapa do funil. Retroceder é livre (ex.: parceiro
   * desistiu); avançar para "aprovado" exige documentos e certificações
   * obrigatórios válidos e trilha concluída.
   */
  async setStage(
    id: string,
    stage: PartnerStage,
    author: string,
    note?: string,
  ): Promise<PartnerWithStatus> {
    await simulateLatency()
    const partner = requireId(id)
    if (!PARTNER_STAGES.includes(stage)) throw new Error('Etapa do funil inválida.')
    if (stage === 'aprovado') {
      const blockers = approvalBlockersFor(partner)
      if (blockers.length > 0) {
        throw new Error(`Não é possível aprovar: ${blockers[0]}.`)
      }
    }
    const previous = partner.stage
    if (previous === stage) return cloneValue(withStatus(partner))
    partner.stage = stage
    partner.history.unshift({
      date: new Date().toISOString(),
      from: previous,
      to: stage,
      author,
      note: note?.trim() || undefined,
    })
    persist(partners)
    return cloneValue(withStatus(partner))
  },

  async toggleTrailStep(id: string, stepId: string, done: boolean): Promise<PartnerWithStatus> {
    await simulateLatency()
    const partner = requireId(id)
    const step = partner.trail.find((item) => item.id === stepId)
    if (!step) throw new Error('Etapa da trilha não encontrada para este parceiro.')
    step.done = done
    step.doneAt = done ? todayKey() : undefined
    persist(partners)
    return cloneValue(withStatus(partner))
  },

  /** Mapa de cobertura: para cada UF, parceiros aprovados e em pipeline. */
  async coverage(): Promise<CoverageItem[]> {
    await simulateLatency()
    return cloneValue(
      BR_UFS.map((uf) => ({
        uf,
        label: UF_LABEL[uf] ?? uf,
        approved: partners.filter((p) => p.stage === 'aprovado' && p.states.includes(uf)).length,
        pipeline: partners.filter((p) => p.stage !== 'aprovado' && p.states.includes(uf)).length,
      })),
    )
  },

  /** Itens vencidos/vencendo (até 30 dias), para os alertas do sino. */
  expiryWarnings(): { partnerId: string; partnerName: string; item: ExpiryStatus }[] {
    const warnings: { partnerId: string; partnerName: string; item: ExpiryStatus }[] = []
    partners.forEach((partner) => {
      docStatuses(partner)
        .filter((item) => item.state !== 'ok')
        .forEach((item) =>
          warnings.push({ partnerId: partner.id, partnerName: partner.name, item }),
        )
      certStatuses(partner)
        .filter((item) => item.state !== 'ok')
        .forEach((item) =>
          warnings.push({ partnerId: partner.id, partnerName: partner.name, item }),
        )
    })
    return warnings
  },

  /** ids dos parceiros com etapa "aprovado" — trava da oferta de OS. */
  approvedIds(): string[] {
    return partners.filter((p) => p.stage === 'aprovado').map((p) => p.id)
  },

  isApproved(id: string | undefined): boolean {
    return typeof id === 'string' && partners.some((p) => p.id === id && p.stage === 'aprovado')
  },

  stageLabel(stage: PartnerStage): string {
    return PARTNER_STAGE_LABEL[stage] ?? stage
  },

  APPROVAL_WARNING,
  DOCUMENT_KINDS,
  REQUIRED_DOCUMENT_KINDS,
  REQUIRED_CERTIFICATION_TYPES,
  REQUIRED_TRAIL: TRAIL_STEPS_BY_EQUIPMENT,
  EQUIPMENT_TYPES,
  UF_LABEL,
  BR_UFS,
}

export const APPROVAL_WARNING_TEXT = APPROVAL_WARNING
export { expiryState as partnerExpiryState }
export type { EquipmentType }
