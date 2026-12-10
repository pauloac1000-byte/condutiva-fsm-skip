import { exampleData } from '@/data/demoData'
import type { AssetType, Plant, ServiceOrder, TeamMember } from '@/services/domainTypes'
import { canViewOrder, currentAccessContext } from '@/services/accessControl'
import { cloneValue, simulateLatency, todayKey } from '@/services/serviceUtils'

/**
 * Sugestão do melhor técnico para uma OS. Calcula uma NOTA (0–100) por
 * técnico/parceiro combinando habilidade no tipo de equipamento, distância
 * aproximada da base até a planta, certificações exigidas pela planta e carga
 * de OS na data. A regra regional participa da ordenação: planta no Mato
 * Grosso oferece primeiro aos parceiros de MT; Sul/Sudeste, primeiro aos
 * internos. O sistema NUNCA atribui sozinho: a confirmação é sempre do
 * Líder Técnico (confirmSuggestion, abaixo).
 */

/** Regiões do país por UF (tabela aproximada, sem geolocalização real). */
const UF_REGION: Record<string, string> = {
  AC: 'Norte',
  AL: 'Nordeste',
  AP: 'Norte',
  AM: 'Norte',
  BA: 'Nordeste',
  CE: 'Nordeste',
  DF: 'Centro-Oeste',
  ES: 'Sudeste',
  GO: 'Centro-Oeste',
  MA: 'Nordeste',
  MT: 'Centro-Oeste',
  MS: 'Centro-Oeste',
  MG: 'Sudeste',
  PA: 'Norte',
  PB: 'Nordeste',
  PR: 'Sul',
  PE: 'Nordeste',
  PI: 'Nordeste',
  RJ: 'Sudeste',
  RN: 'Nordeste',
  RS: 'Sul',
  RO: 'Norte',
  RR: 'Norte',
  SC: 'Sul',
  SP: 'Sudeste',
  SE: 'Nordeste',
  TO: 'Norte',
}

/** UF da cidade base de cada pessoa da equipe de exemplo. */
const BASE_CITY_UF: Record<string, string> = {
  Campinas: 'SP',
  Sorocaba: 'SP',
  'Belo Horizonte': 'MG',
  Curitiba: 'PR',
  'Porto Alegre': 'RS',
  Cuiabá: 'MT',
  Rondonópolis: 'MT',
  Goiânia: 'GO',
  'Rio Verde': 'GO',
}

function regionOfUf(uf: string): string | undefined {
  return UF_REGION[uf]
}

function baseUfOf(member: TeamMember): string {
  return BASE_CITY_UF[member.baseCity] ?? member.states[0] ?? ''
}

/** Distância aproximada (km) da base da pessoa até a planta, por estado. */
export function approxDistanceKm(member: TeamMember, plant?: Plant): number {
  if (!plant) return 900
  const baseUf = baseUfOf(member)
  if (baseUf === plant.state) return 150
  if (member.states.includes(plant.state)) return 450
  if (regionOfUf(baseUf) === regionOfUf(plant.state)) return 950
  return 1700
}

/** Tipo de equipamento da OS: pelo ativo vinculado ou pelo tipo de serviço. */
export function skillTypeForOrder(order: ServiceOrder): AssetType | null {
  if (order.assetId) {
    const asset = exampleData.assets.find((item) => item.id === order.assetId)
    if (asset) return asset.type
  }
  const title = order.type.toLowerCase()
  if (title.includes('sensor') || title.includes('calibra')) return 'Sensor de Umidade'
  if (title.includes('painel')) return 'Painel Elétrico'
  if (
    title.includes('comissionamento') ||
    title.includes('automação') ||
    title.includes('supervisório')
  )
    return 'Supervisório'
  return 'Controlador'
}

/** Certificações (NRs) exigidas pela planta, extraídas das exigências. */
export function requiredCertificationsFor(plant?: Plant): string[] {
  if (!plant) return []
  return [...new Set(plant.securityRequirements.match(/NR-\d+/g) ?? [])]
}

/** Planta da OS: por plantId, pelo ativo vinculado ou pela UF no "location". */
export function plantForOrder(order: ServiceOrder): Plant | undefined {
  if (order.plantId) {
    const direct = exampleData.plants.find((item) => item.id === order.plantId)
    if (direct) return direct
  }
  if (order.assetId) {
    const asset = exampleData.assets.find((item) => item.id === order.assetId)
    const viaAsset = asset && exampleData.plants.find((item) => item.id === asset.plantId)
    if (viaAsset) return viaAsset
  }
  const match = order.location.match(/\/([A-Z]{2})\s*$/)
  if (match) return exampleData.plants.find((item) => item.state === match[1])
  return undefined
}

/** OS ativas do técnico na data de referência (excluindo a própria OS). */
export function loadCountFor(memberId: string, order: ServiceOrder, refDate: string): number {
  const closed = new Set(['Concluída', 'Cancelada'])
  const refDay = refDate.slice(0, 10)
  return exampleData.orders.filter(
    (item) =>
      item.id !== order.id &&
      item.technicianId === memberId &&
      !closed.has(item.status) &&
      (item.scheduledAt ?? item.openedAt).slice(0, 10) === refDay,
  ).length
}

export interface TechnicianSuggestion {
  memberId: string
  name: string
  kind: 'Interno' | 'Parceiro'
  baseCity: string
  /** Nota final (0–100), já com o fator regional. */
  score: number
  skillLevel: number
  distanceKm: number
  loadCount: number
  certificationsOk: boolean
  missingCertifications: string[]
  /** Verdadeiro quando a pessoa ganhou prioridade pela regra regional. */
  regionPriority: boolean
  reasons: string[]
}

const SKILL_SCORE: Record<number, number> = { 0: 0, 1: 40, 2: 70, 3: 100 }
const SKILL_LABEL: Record<number, string> = { 1: 'básica', 2: 'plena', 3: 'alta' }

function scoreFromDistance(km: number): number {
  return Math.max(0, Math.min(100, 100 - (km - 100) / 14))
}

function scoreFromLoad(count: number): number {
  return Math.max(0, 100 - count * 25)
}

function certIsExpired(expiresAt: string, refDate: string): boolean {
  return expiresAt.slice(0, 10) < refDate.slice(0, 10)
}

/**
 * Calcula a nota de um técnico para a OS. Peso: habilidade 35%, distância
 * 25%, certificações 20%, carga 10% e região 10% (bônus de prioridade).
 */
export function scoreTechnician(member: TeamMember, order: ServiceOrder): TechnicianSuggestion {
  const plant = plantForOrder(order)
  const refDate = order.scheduledAt ?? todayKey()
  const skillType = skillTypeForOrder(order)
  const requiredCerts = requiredCertificationsFor(plant)

  const skill = skillType ? member.skills.find((item) => item.type === skillType) : undefined
  const skillLevel = skill?.level ?? 0
  const skillScore = skillType ? SKILL_SCORE[skillLevel] : 60

  const distanceKm = approxDistanceKm(member, plant)
  const distanceScore = scoreFromDistance(distanceKm)

  const missingCertifications = requiredCerts.filter((cert) => {
    const owned = member.certifications.find((item) => item.type === cert)
    return !owned || certIsExpired(owned.expiresAt, refDate)
  })
  const certificationsOk = requiredCerts.length === 0 || missingCertifications.length === 0
  const certScore = requiredCerts.length
    ? ((requiredCerts.length - missingCertifications.length) / requiredCerts.length) * 100
    : 100

  const loadCount = loadCountFor(member.id, order, refDate)
  const loadScore = scoreFromLoad(loadCount)

  const plantUf = plant?.state ?? ''
  const plantRegion = regionOfUf(plantUf)
  // Regra regional: MT → parceiros de MT primeiro; Sul/Sudeste → internos.
  const regionPriority =
    plantUf === 'MT'
      ? member.type === 'Parceiro' && member.states.includes('MT')
      : plantRegion === 'Sul' || plantRegion === 'Sudeste'
        ? member.type === 'Interno'
        : false
  const regionScore = regionPriority ? 100 : 50

  const score = Math.round(
    skillScore * 0.35 +
      distanceScore * 0.25 +
      certScore * 0.2 +
      loadScore * 0.1 +
      regionScore * 0.1,
  )

  const reasons: string[] = []
  if (skillType) {
    reasons.push(
      skillLevel > 0
        ? `Habilidade ${SKILL_LABEL[skillLevel]} em ${skillType}`
        : `Sem habilidade registrada em ${skillType}`,
    )
  }
  reasons.push(
    `Base em ${member.baseCity} — ~${distanceKm} km até a planta (${plant ? `${plant.city}/${plant.state}` : 'não informada'})`,
  )
  if (requiredCerts.length === 0) {
    reasons.push('A planta não exige certificações específicas')
  } else if (certificationsOk) {
    reasons.push(`Possui as certificações exigidas (${requiredCerts.join(', ')})`)
  } else {
    reasons.push(`Falta ${missingCertifications.join(', ')} (exigido pela planta)`)
  }
  reasons.push(loadCount === 0 ? 'Sem OS na data' : `${loadCount} OS na data`)
  if (plantUf === 'MT') {
    reasons.push(
      regionPriority
        ? 'Parceiro no MT — prioridade regional para Mato Grosso'
        : 'Sem prioridade regional (planta no MT prefere parceiros de MT)',
    )
  } else if (plantRegion === 'Sul' || plantRegion === 'Sudeste') {
    reasons.push(
      regionPriority
        ? `Técnico interno — prioridade regional para o ${plantRegion}`
        : `Sem prioridade regional (o ${plantRegion} prefere internos)`,
    )
  }

  return {
    memberId: member.id,
    name: member.name,
    kind: member.type,
    baseCity: member.baseCity,
    score,
    skillLevel,
    distanceKm,
    loadCount,
    certificationsOk,
    missingCertifications,
    regionPriority,
    reasons,
  }
}

/** Ordenação final: prioridade regional primeiro, depois a nota. */
export function rankSuggestions(order: ServiceOrder): TechnicianSuggestion[] {
  const candidates = exampleData.team
    .filter((member) => member.active)
    .map((member) => scoreTechnician(member, order))
  return candidates
    .sort((a, b) => {
      const tierA = a.regionPriority ? 0 : 1
      const tierB = b.regionPriority ? 0 : 1
      if (tierA !== tierB) return tierA - tierB
      if (b.score !== a.score) return b.score - a.score
      return a.name.localeCompare(b.name, 'pt-BR')
    })
    .slice(0, 3)
}

export const technicianSuggestionService = {
  /** Os 3 melhores técnicos/parceiros para a OS, com nota e motivo. */
  async suggestForOrder(orderId: string): Promise<TechnicianSuggestion[]> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = exampleData.orders.find((item) => item.id === orderId)
    if (!order || !canViewOrder(context, order)) {
      throw new Error('Ordem de serviço não encontrada.')
    }
    return cloneValue(rankSuggestions(order))
  },

  /** Nome da pessoa da equipe por id (para exibir a designação atual). */
  memberName(memberId: string): string | undefined {
    return exampleData.team.find((member) => member.id === memberId)?.name
  },

  /**
   * Confirma a designação do técnico na OS. EXCLUSIVIDADE do Líder Técnico —
   * o Gestor acompanha em leitura e o sistema nunca atribui sozinho.
   */
  async confirmSuggestion(orderId: string, memberId: string): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    if (context.profile !== 'lider') {
      throw new Error('Somente o Líder Técnico confirma a designação do técnico.')
    }
    const order = exampleData.orders.find((item) => item.id === orderId)
    if (!order || !canViewOrder(context, order)) {
      throw new Error('Ordem de serviço não encontrada.')
    }
    const member = exampleData.team.find((item) => item.id === memberId && item.active)
    if (!member) throw new Error('Técnico não encontrado na equipe.')
    const previous = order.technicianId
    order.technicianId = member.id
    order.history.push({
      id: `${order.id}-H${Date.now()}`,
      date: new Date().toISOString(),
      event: previous
        ? `confirmou a sugestão do sistema e reatribuiu a OS de ${this.memberName(previous) ?? previous} para ${member.name}`
        : `confirmou a sugestão do sistema e designou ${member.name} para a OS`,
      author: context.userName,
    })
    return cloneValue(order)
  },
}
