import { currentAccessContext, PermissionDeniedError, type AccessContext } from './accessControl'
import { cloneValue, simulateLatency } from './serviceUtils'
import {
  ASSET_TYPE_OPTIONS,
  exampleData,
  UF_OPTIONS,
  type AssetType,
  type ProfileRole,
  type TeamCertification,
  type TeamMember,
  type TeamSkill,
} from '../data/exampleData'

export { ASSET_TYPE_OPTIONS, UF_OPTIONS }
export type { AssetType, TeamCertification, TeamMember, TeamSkill }

/** Dados de entrada do formulário de pessoa da equipe. */
export interface TeamMemberInput {
  name: string
  type: 'Interno' | 'Parceiro'
  baseCity: string
  states: string[]
  costPerHour?: number
  costPerKm?: number
  travelDayRate?: number
  phone: string
  email: string
  loginProfile?: ProfileRole
  skills: TeamSkill[]
  certifications: Array<{ id?: string; type: string; expiresAt: string }>
}

/** Pessoa já com o recorte de acesso aplicado (custos/matrix removidos). */
export type TeamMemberView = TeamMember

export class TeamValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'TeamValidationError'
  }
}

/** Armazenamento em memória, semeado dos dados de exemplo. */
const store: { team: TeamMember[] } = {
  team: cloneValue(exampleData.team),
}

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

const isValidDate = (value: string) =>
  /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(new Date(`${value}T12:00:00`).getTime())

const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(value.trim())

const isValidPhone = (value: string) =>
  value.replace(/\D/g, '').length >= 10 && value.replace(/\D/g, '').length <= 11

/** Dias restantes até a validade (negativo = já venceu); base fixa ao meio-dia. */
function daysUntil(dateISO: string): number {
  const today = new Date()
  today.setHours(12, 0, 0, 0)
  const target = new Date(`${dateISO}T12:00:00`)
  return Math.round((target.getTime() - today.getTime()) / 86_400_000)
}

/** Perfis que veem TODA a equipe (com ou sem custos). */
const FULL_TEAM_VIEW: ProfileRole[] = ['gestor', 'lider', 'comercial']

/** Perfis que podem cadastrar/editar/desativar pessoas. */
const TEAM_WRITE_PROFILES: ProfileRole[] = ['gestor', 'lider']

/**
 * Visibilidade por perfil:
 * - gestor, lider e comercial: toda a equipe (comercial em visão básica)
 * - tecnico e parceiro: apenas o próprio cadastro (vínculo loginProfile)
 */
function visibleTeam(context: AccessContext): TeamMember[] {
  const all = store.team
  if (FULL_TEAM_VIEW.includes(context.profile)) return all
  const linked = all.filter((member) => member.loginProfile === context.profile)
  return linked.length > 0 ? linked : []
}

/**
 * Recorte por perfil antes de devolver à tela:
 * - gestor: custos + matriz técnica completos
 * - lider: matriz técnica completa, SEM custos
 * - comercial: visão básica — sem custos e sem a matriz de habilidades
 * - tecnico/parceiro: o próprio cadastro, sem custos, com a própria matriz
 */
function applyViewRestrictions(member: TeamMember, context: AccessContext): TeamMemberView {
  let view = cloneValue(member)
  if (context.profile === 'gestor') return view
  if (context.profile === 'lider') {
    return { ...view, costPerHour: undefined, costPerKm: undefined, travelDayRate: undefined }
  }
  if (context.profile === 'comercial') {
    return {
      ...view,
      costPerHour: undefined,
      costPerKm: undefined,
      travelDayRate: undefined,
      skills: [],
    }
  }
  // tecnico / parceiro: o próprio cadastro, sem custos
  return { ...view, costPerHour: undefined, costPerKm: undefined, travelDayRate: undefined }
}

function validate(input: TeamMemberInput): void {
  const required: Array<[unknown, string]> = [
    [input.name, 'Nome é obrigatório.'],
    [input.type, 'Tipo (interno ou parceiro) é obrigatório.'],
    [input.baseCity, 'Cidade base é obrigatória.'],
    [input.phone, 'Telefone é obrigatório.'],
    [input.email, 'E-mail é obrigatório.'],
  ]
  for (const [value, message] of required) {
    if (!String(value ?? '').trim()) throw new TeamValidationError(message)
  }
  if (input.name.trim().length < 3) {
    throw new TeamValidationError('Informe o nome completo da pessoa.')
  }
  if (!isValidEmail(input.email)) {
    throw new TeamValidationError('E-mail inválido.')
  }
  if (!isValidPhone(input.phone)) {
    throw new TeamValidationError('Telefone inválido. Use DDD + número, ex.: (19) 99123-4455.')
  }
  if (input.type !== 'Interno' && input.type !== 'Parceiro') {
    throw new TeamValidationError('Tipo inválido: use Interno ou Parceiro.')
  }
  if (input.states.length === 0) {
    throw new TeamValidationError('Selecione pelo menos um estado atendido (UF).')
  }
  for (const state of input.states) {
    if (!UF_OPTIONS.includes(state as (typeof UF_OPTIONS)[number])) {
      throw new TeamValidationError(`UF inválida: ${state}.`)
    }
  }
  if (new Set(input.states).size !== input.states.length) {
    throw new TeamValidationError('Há estados repetidos na lista de UFs atendidas.')
  }
  const costs: Array<[number | undefined, string]> = [
    [input.costPerHour, 'Custo por hora'],
    [input.costPerKm, 'Custo por km'],
    [input.travelDayRate, 'Diária de viagem'],
  ]
  for (const [value, label] of costs) {
    if (value === undefined) continue
    if (!Number.isFinite(value) || value < 0) {
      throw new TeamValidationError(`${label} deve ser um valor em reais válido (≥ 0).`)
    }
  }
  // Matriz de habilidades: no máximo um nível por tipo de equipamento.
  const seenTypes = new Set<AssetType>()
  for (const skill of input.skills) {
    if (!ASSET_TYPES.includes(skill.type)) {
      throw new TeamValidationError('Tipo de equipamento inválido na matriz de habilidades.')
    }
    if (seenTypes.has(skill.type)) {
      throw new TeamValidationError(`Habilidade repetida para ${skill.type}.`)
    }
    seenTypes.add(skill.type)
    if (skill.level !== 1 && skill.level !== 2 && skill.level !== 3) {
      throw new TeamValidationError(`Nível inválido para ${skill.type}: use 1, 2 ou 3.`)
    }
  }
  // Certificações: tipo obrigatório + validade futura ou recente.
  const certLabels = new Set<string>()
  for (const cert of input.certifications) {
    const label = cert.type.trim()
    if (!label) throw new TeamValidationError('Informe o tipo da certificação.')
    if (!isValidDate(cert.expiresAt)) {
      throw new TeamValidationError(`Validade inválida para ${label} (use AAAA-MM-DD).`)
    }
    const key = normalize(label)
    if (certLabels.has(key)) {
      throw new TeamValidationError(`Certificação ${label} está duplicada.`)
    }
    certLabels.add(key)
  }
}

const ASSET_TYPES = ASSET_TYPE_OPTIONS

/**
 * Compatibilidade com o Painel: visão de técnico disponível para
 * reatribuição de ordens (derivada da equipe, sem custos).
 */
export interface Technician {
  id: string
  name: string
  type: 'Interno' | 'Parceiro'
  /** Especialidade derivada da habilidade de maior nível. */
  specialty: string
  utilization: number
  activeOrders: number
  email: string
}

const SPECIALTY_BY_SKILL: Record<AssetType, string> = {
  'Sensor de Umidade': 'Sensores de Umidade',
  Controlador: 'Automação Industrial',
  'Painel Elétrico': 'Painéis Elétricos',
  Supervisório: 'Automação Industrial',
  Outro: 'Automação Industrial',
}

/** Resultado do cálculo de alertas de certificação (consumido pelo alertService). */
export interface CertificationAlertDraft {
  memberId: string
  memberName: string
  loginProfile?: ProfileRole
  certId: string
  certType: string
  /** Validade da certificação (AAAA-MM-DD). */
  expiresAt: string
  /** Dias restantes; ≤ 0 significa vencida. */
  daysLeft: number
  severity: 'warning' | 'danger'
}

/** Limiar (dias) para alertar sobre validade de certificação. */
export const CERTIFICATION_WARNING_DAYS = 30

/** Calcula os alertas de certificação de toda a equipe (na camada de serviços). */
export function certificationAlertDrafts(): CertificationAlertDraft[] {
  const drafts: CertificationAlertDraft[] = []
  for (const member of store.team) {
    if (!member.active) continue
    for (const cert of member.certifications) {
      const daysLeft = daysUntil(cert.expiresAt)
      if (daysLeft > CERTIFICATION_WARNING_DAYS) continue
      drafts.push({
        memberId: member.id,
        memberName: member.name,
        loginProfile: member.loginProfile,
        certId: cert.id,
        certType: cert.type,
        expiresAt: cert.expiresAt,
        daysLeft,
        severity: daysLeft <= 0 ? 'danger' : 'warning',
      })
    }
  }
  return drafts
}

/** Gera a mensagem do alerta em português (mesma regra para sino e painel). */
export function certificationAlertText(draft: CertificationAlertDraft): {
  title: string
  description: string
} {
  const when =
    draft.daysLeft === 1
      ? 'vence amanhã'
      : draft.daysLeft === 0
        ? 'vence hoje'
        : draft.daysLeft < 0
          ? `está vencida há ${Math.abs(draft.daysLeft)} dia${Math.abs(draft.daysLeft) === 1 ? '' : 's'}`
          : `vence em ${draft.daysLeft} dias`
  return {
    title: `${draft.certType} de ${draft.memberName} ${when}`,
    description:
      draft.severity === 'danger'
        ? `Certificação ${draft.certType} vencida. A pessoa não pode ser escalada para serviços que a exijam até regularizar.`
        : `A certificação ${draft.certType} de ${draft.memberName} ${when}. Programe a renovação.`,
  }
}

function nextId(): string {
  const numericIds = store.team
    .map((member) => Number(member.id.replace(/\D/g, '')))
    .filter((value) => Number.isFinite(value))
  const next = (numericIds.length > 0 ? Math.max(...numericIds) : 0) + 1
  return `mem-${String(next).padStart(2, '0')}`
}

function requireTeamView(context: AccessContext): void {
  if (
    !FULL_TEAM_VIEW.includes(context.profile) &&
    context.profile !== 'tecnico' &&
    context.profile !== 'parceiro'
  ) {
    throw new PermissionDeniedError('Seu perfil não tem permissão para ver a equipe.')
  }
}

export const teamService = {
  /** Lista de pessoas visíveis para o perfil atual, com o recorte aplicado. */
  async list(): Promise<TeamMemberView[]> {
    await simulateLatency()
    const context = currentAccessContext()
    requireTeamView(context)
    return visibleTeam(context).map((member) => applyViewRestrictions(member, context))
  },

  /** Busca uma pessoa visível para o perfil atual. */
  async get(id: string): Promise<TeamMemberView> {
    await simulateLatency()
    const context = currentAccessContext()
    requireTeamView(context)
    const member = visibleTeam(context).find((item) => item.id === id)
    if (!member) {
      throw new PermissionDeniedError('Você não tem permissão para ver esta pessoa da equipe.')
    }
    return applyViewRestrictions(member, context)
  },

  /** UFs disponíveis no multi-select de estados atendidos. */
  async listStates(): Promise<string[]> {
    await simulateLatency()
    return cloneValue([...UF_OPTIONS])
  },

  /** Cria uma pessoa (gestor ou líder técnico). */
  async create(input: TeamMemberInput): Promise<TeamMemberView> {
    await simulateLatency()
    const context = currentAccessContext()
    if (!TEAM_WRITE_PROFILES.includes(context.profile)) {
      throw new PermissionDeniedError('Seu perfil não tem permissão para cadastrar pessoas.')
    }
    const clean: TeamMemberInput = cloneValue(input)
    validate(clean)
    const member: TeamMember = {
      id: nextId(),
      name: clean.name.trim(),
      type: clean.type,
      baseCity: clean.baseCity.trim(),
      states: [...new Set(clean.states)],
      costPerHour: clean.costPerHour,
      costPerKm: clean.costPerKm,
      travelDayRate: clean.travelDayRate,
      phone: clean.phone.trim(),
      email: clean.email.trim().toLowerCase(),
      loginProfile: clean.loginProfile,
      skills: clean.skills,
      certifications: clean.certifications.map((cert, index) => ({
        id: `cert-${Date.now()}-${index}`,
        type: cert.type.trim(),
        expiresAt: cert.expiresAt,
      })),
      active: true,
      createdAt: new Date().toISOString().slice(0, 10),
    }
    store.team.push(member)
    return applyViewRestrictions(member, context)
  },

  /** Atualiza uma pessoa (gestor ou líder técnico). */
  async update(id: string, input: TeamMemberInput): Promise<TeamMemberView> {
    await simulateLatency()
    const context = currentAccessContext()
    if (!TEAM_WRITE_PROFILES.includes(context.profile)) {
      throw new PermissionDeniedError('Seu perfil não tem permissão para editar pessoas.')
    }
    const member = store.team.find((item) => item.id === id)
    if (!member) throw new TeamValidationError('Pessoa da equipe não encontrada.')
    const clean: TeamMemberInput = cloneValue(input)
    validate(clean)
    member.name = clean.name.trim()
    member.type = clean.type
    member.baseCity = clean.baseCity.trim()
    member.states = [...new Set(clean.states)]
    // Perfis que não enxergam custos enviam undefined: preserva o valor atual.
    member.costPerHour = clean.costPerHour ?? member.costPerHour
    member.costPerKm = clean.costPerKm ?? member.costPerKm
    member.travelDayRate = clean.travelDayRate ?? member.travelDayRate
    member.phone = clean.phone.trim()
    member.email = clean.email.trim().toLowerCase()
    member.loginProfile = clean.loginProfile
    member.skills = clean.skills
    member.certifications = clean.certifications.map((cert, index) => ({
      id: cert.id ?? `cert-${Date.now()}-${index}`,
      type: cert.type.trim(),
      expiresAt: cert.expiresAt,
    }))
    return applyViewRestrictions(member, context)
  },

  /** Soft delete: desativa a pessoa sem apagar o histórico. Reativa com true. */
  async setActive(id: string, active: boolean): Promise<TeamMemberView> {
    await simulateLatency()
    const context = currentAccessContext()
    if (!TEAM_WRITE_PROFILES.includes(context.profile)) {
      throw new PermissionDeniedError(
        active
          ? 'Seu perfil não tem permissão para reativar pessoas.'
          : 'Seu perfil não tem permissão para desativar pessoas.',
      )
    }
    const member = store.team.find((item) => item.id === id)
    if (!member) throw new TeamValidationError('Pessoa da equipe não encontrada.')
    member.active = active
    return applyViewRestrictions(member, context)
  },

  /**
   * Técnicos disponíveis para reatribuição de ordens (usado pelo Painel).
   * Derivado da equipe ativa, sem expor custos nem matriz completa.
   */
  async listAvailable(): Promise<Technician[]> {
    await simulateLatency()
    return store.team
      .filter((member) => member.active)
      .map((member) => {
        const topSkill = [...member.skills].sort((a, b) => b.level - a.level)[0]
        return {
          id: member.id,
          name: member.name,
          type: member.type,
          specialty: topSkill
            ? (SPECIALTY_BY_SKILL[topSkill.type] ?? 'Automação Industrial')
            : 'Automação Industrial',
          utilization: 0,
          activeOrders: 0,
          email: member.email,
        }
      })
  },

  /**
   * Pessoa da equipe vinculada ao perfil de login simulado (Técnico e
   * Parceiro Externo usam isto para casar com as próprias ordens).
   */
  async getByUserId(profile: ProfileRole): Promise<TeamMemberView | null> {
    await simulateLatency()
    const context = currentAccessContext()
    requireTeamView(context)
    if (
      context.profile !== profile &&
      context.profile !== 'gestor' &&
      context.profile !== 'lider'
    ) {
      throw new PermissionDeniedError('Você não tem permissão para ver esta pessoa da equipe.')
    }
    const member = store.team.find((item) => item.loginProfile === profile)
    if (!member) return null
    return applyViewRestrictions(member, context)
  },
}
