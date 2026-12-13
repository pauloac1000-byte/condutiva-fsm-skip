import { SEGMENT_OPTIONS, type Priority, type ReportActivityType } from '@/data/exampleData'
import {
  clientService,
  type ClientInput,
  type PlantInput,
  type SuggestedClientData,
} from '@/services/clientService'
import { assetService, type Asset } from '@/services/assetService'
import type { Plant, Client } from '@/services/clientService'
import type { ParsedOrder } from '@/services/orderImportParser'

/**
 * Casamento importação ↔ cadastro: cruza os dados EXTRAÍDOS do texto colado
 * com o cadastro (CNPJ → cliente; fantasia/endereço/cidade → planta;
 * equipamentos citados → ativos). NUNCA grava nada: só sugere — cliente e
 * planta não encontrados ficam vazios para escolha manual no cadastro.
 */

/** Resultado do casamento do texto importado com o cadastro. */
export interface ImportMatch {
  clientMatch?: Client
  plantMatch?: Plant
  assetMatches: Asset[]
  /** Ativos citados no texto que não casaram com o cadastro. */
  assetUnmatched: string[]
}

/** Proposta de cadastro de cliente (e planta) extraída do PDF importado. */
export interface SuggestedRegistration {
  client: Omit<ClientInput, 'erpCode' | 'segment'> & { erpCode?: string; segment?: string }
  plant: Omit<PlantInput, 'clientId' | 'accessHours' | 'securityRequirements'> & {
    accessHours?: string
    securityRequirements?: string
  }
}

/** Rascunho aprovado no painel de importação, enviado ao formulário de OS. */
export interface ImportedOrderDraft {
  appliedClient?: SuggestedClientData
  /**
   * Cadastro proposto quando o cliente/planta do PDF não existe no sistema.
   * NADA é gravado automaticamente: o NewOrder mostra o painel de revisão e
   * só grava o cliente/planta quando o operador aprovar lá.
   */
  suggestedRegistration?: SuggestedRegistration
  /** Nome do solicitante quando NÃO casou com o cadastro (só informativo). */
  clientNotFoundName?: string
  plantNotFoundName?: string
  description?: string
  priority?: Priority
  /** Prazo extraído do relatório (previsão de entrega), ajustável na tela. */
  deadline?: string
  activities: ReportActivityType[]
  equipmentMentions: string[]
  /** Número da OS extraído do PDF, no formato "OS xxxx" (ex.: "OS 3060"). */
  orderNumber?: string
  /** Número bruto do relatório (ex.: "3.060"), mantido para compatibilidade. */
  reportNumber?: string
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/** Atividades sugeridas a partir das palavras do texto importado. */
export function inferActivities(text: string): ReportActivityType[] {
  const normalized = normalize(text)
  const suggestions: ReportActivityType[] = []
  const rules: Array<[RegExp, ReportActivityType]> = [
    [/calibra/, 'calibração'],
    [/treinament/, 'treinamento'],
    [/acompanham/, 'acompanhamento'],
    [/limpeza|sanitiz/, 'limpeza'],
    [
      /verifica(ç|c)(ã|a)o de funcionamento|verificar o funcionamento|teste de funcionamento/,
      'verificação de funcionamento',
    ],
    [/manuten(ç|c)(ã|a)o|montagem|instala(ç|c)(ã|a)o|reparo/, 'manutenção'],
  ]
  for (const [pattern, activity] of rules) {
    if (pattern.test(normalized) && !suggestions.includes(activity)) suggestions.push(activity)
  }
  return suggestions
}

/** Procura o cliente no cadastro pelo CNPJ extraído (somente dígitos). */
function findClientByCnpj(cnpj?: string): Client | undefined {
  if (!cnpj) return undefined
  const wanted = cnpj.replace(/\D/g, '')
  if (!wanted) return undefined
  return clientService.list().find((client) => client.cnpj.replace(/\D/g, '') === wanted)
}

/**
 * Planta: quando o cliente casou, procura entre as plantas dele por nome,
 * endereço ou cidade; senão, procura por nome/endereço em todo o cadastro.
 */
function findPlant(parsed: ParsedOrder, client?: Client): Plant | undefined {
  const candidates = client ? clientService.plantsByClient(client.id) : clientService.allPlants()
  const wantedName = parsed.plantName ? normalize(parsed.plantName) : undefined
  const wantedAddress = parsed.plantAddress ? normalize(parsed.plantAddress) : undefined
  const wantedCity = parsed.city ? normalize(parsed.city) : undefined

  // 1) Nome da fantasia contido no nome da planta (ou vice-versa).
  if (wantedName) {
    const byName = candidates.find((plant) => {
      const name = normalize(plant.name)
      return name.includes(wantedName) || wantedName.includes(name)
    })
    if (byName) return byName
  }
  // 2) Endereço.
  if (wantedAddress) {
    const byAddress = candidates.find((plant) => normalize(plant.address).includes(wantedAddress))
    if (byAddress) return byAddress
  }
  // 3) Cidade (com UF quando presente).
  if (wantedCity) {
    const byCity = candidates.find(
      (plant) =>
        normalize(plant.city) === wantedCity && (!parsed.state || plant.state === parsed.state),
    )
    if (byCity) return byCity
  }
  return undefined
}

/** Ativos do cadastro cujo modelo/série cita um equipamento do texto. */
function findAssets(parsed: ParsedOrder): { matches: Asset[]; unmatched: string[] } {
  const catalog = assetService.listForClientSync({})
  const matches: Asset[] = []
  const unmatched: string[] = []
  for (const mention of parsed.equipmentMentions) {
    const wanted = normalize(mention)
    const found = catalog.find((asset) => {
      const haystack = normalize(`${asset.type} ${asset.model} ${asset.serialNumber}`)
      return haystack.includes(wanted) || wanted.includes(haystack)
    })
    if (found && !matches.some((asset) => asset.id === found.id)) {
      matches.push(found)
    } else if (!found) {
      unmatched.push(mention)
    }
  }
  return { matches, unmatched }
}

/**
 * Cruza o texto importado com o cadastro. Nunca lança e nunca grava:
 * cliente/planta/ativos ausentes no cadastro ficam de fora da sugestão.
 */
export function matchParsedOrder(parsed: ParsedOrder): ImportMatch {
  const clientMatch = findClientByCnpj(parsed.cnpj)
  const plantMatch = findPlant(parsed, clientMatch)
  const { matches, unmatched } = findAssets(parsed)
  return {
    clientMatch,
    plantMatch: plantMatch?.clientId === clientMatch?.id ? plantMatch : plantMatch,
    assetMatches: matches,
    assetUnmatched: unmatched,
  }
}

/** Monta os dados do cliente aprovados a partir do casamento (sem criar nada). */
export function suggestedClientFrom(match: ImportMatch): SuggestedClientData | undefined {
  if (!match.clientMatch) return undefined
  const client = match.clientMatch
  const plant = match.plantMatch
  return {
    clientId: client.id,
    clientName: client.name,
    cnpj: client.cnpj,
    erpCode: client.erpCode,
    segment: client.segment,
    contact: client.contact,
    phone: client.phone,
    plantId: plant?.id,
    plantName: plant?.name,
    plantAddress: plant?.address,
    plantCity: plant?.city,
    plantState: plant?.state,
    accessHours: plant?.accessHours,
    securityRequirements: plant?.securityRequirements,
  }
}

/**
 * Proposta de CADASTRO (cliente + planta) pré-preenchida com os dados
 * extraídos do PDF — usada quando o cliente ainda não existe no sistema.
 * Só vira gravação depois da aprovação no painel de revisão do NewOrder.
 */
export function suggestedRegistrationFrom(
  parsed: ParsedOrder,
  match: ImportMatch,
): SuggestedRegistration | undefined {
  if (match.clientMatch || !parsed.clientName) return undefined
  const segment = SEGMENT_OPTIONS.includes(parsed.segment as never) ? parsed.segment : undefined
  const client = {
    name: parsed.clientName,
    cnpj: parsed.cnpj ? formatCnpjDigits(parsed.cnpj) : '',
    segment,
    city: parsed.city,
    state: parsed.state,
    contact: parsed.contactName,
    phone: parsed.phone,
  }
  const plant = {
    name: parsed.plantName ?? parsed.clientName,
    address: [parsed.plantAddress, parsed.plantNeighborhood].filter(Boolean).join(', '),
    city: parsed.city,
    state: parsed.state,
    cep: parsed.cep,
    accessHours: parsed.accessHours,
  }
  return { client, plant }
}

function formatCnpjDigits(cnpj: string): string {
  const digits = cnpj.replace(/\D/g, '')
  if (digits.length !== 14) return cnpj
  return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
}

/** Rascunho completo do painel de aprovação, para alimentar o formulário de OS. */
export function draftFromImport(parsed: ParsedOrder, match: ImportMatch): ImportedOrderDraft {
  const sectionsForActivities = [
    parsed.description,
    parsed.executionModel,
    parsed.sectionsText,
    parsed.equipmentMentions.join(' '),
  ]
    .filter(Boolean)
    .join('\n')
  return {
    appliedClient: suggestedClientFrom(match),
    suggestedRegistration: suggestedRegistrationFrom(parsed, match),
    clientNotFoundName: match.clientMatch ? undefined : parsed.clientName,
    plantNotFoundName: match.plantMatch ? undefined : parsed.plantName,
    description: parsed.description,
    priority: parsed.priority,
    deadline: parsed.deliveryDate,
    activities: inferActivities(sectionsForActivities),
    equipmentMentions: parsed.equipmentMentions,
    orderNumber: parsed.orderNumber,
    reportNumber: parsed.reportNumber,
  }
}
