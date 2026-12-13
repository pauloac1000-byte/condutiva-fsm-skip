import type { SuggestedClientData } from '@/services/clientService'
import type { Priority } from '@/data/exampleData'

/**
 * Parser client-side do texto de uma OS colado pelo usuário (copiado de um
 * PDF no formato "RELATÓRIO DE SERVIÇO - Nº 3.060"). Extrai dados SUGERIDOS:
 * nada aqui grava cliente, planta ou OS — a tela mostra tudo no painel
 * "Aprovar dados sugeridos" e a gravação passa pelo orderService.
 */

/** Resultado do parsing do texto colado. */
export interface ParsedOrder {
  /** Número da OS no formato "OS xxxx" (ex.: "OS 3060"). */
  orderNumber?: string
  /** Número bruto do relatório (ex.: "3.060"), mantido para avisos. */
  reportNumber?: string
  /** Razão social do solicitante (cliente). */
  clientName?: string
  /** CNPJ do cliente, somente dígitos (quando presente no texto). */
  cnpj?: string
  /** Nome de fantasia (ex.: "FAZENDA DOIS IRMAOS"). */
  plantName?: string
  /** Endereço da planta. */
  plantAddress?: string
  /** Bairro. */
  plantNeighborhood?: string
  /** Cidade. */
  city?: string
  /** UF (ex.: "MT"). */
  state?: string
  /** CEP, somente dígitos. */
  cep?: string
  /** Telefone de contato. */
  phone?: string
  /** Data de abertura (AAAA-MM-DD). */
  openedAt?: string
  /** Previsão de entrega (AAAA-MM-DD). */
  deliveryDate?: string
  /** Contato no cliente (nome, quando citado). */
  contactName?: string
  /** Horário de acesso à planta (ex.: "07h às 17h"). */
  accessHours?: string
  /** Segmento do cliente, quando citado no texto. */
  segment?: string
  /** Técnico responsável citado no modelo. */
  technicianName?: string
  /** Conteúdo da seção "Serviço a ser executado: Objetivo e abrangência". */
  description?: string
  /** Modelo de execução (liberação por etapas). */
  executionModel?: string
  /** Seções "Mecânico/Elétrico/Pneumático" concatenadas. */
  sectionsText?: string
  /** Equipamentos citados (ex.: "RG-5200", "PT100", "sonda de umidade"). */
  equipmentMentions: string[]
  /** Prioridade sugerida ("Parada de produção" → Crítica). */
  priority?: Priority
  /** Avisos sobre trechos reconhecidos ou não reconhecidos. */
  warnings: string[]
}

/** Normaliza texto para comparação: minúsculas e sem acentos. */
function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

/** Converte DD/MM/AAAA (ou DD-MM-AAAA) para AAAA-MM-DD. */
function toIsoDate(raw: string): string | undefined {
  const match = raw.match(/(\d{2})[/\-.](\d{2})[/\-.](\d{4})/)
  if (!match) return undefined
  const [, day, month, year] = match
  const iso = `${year}-${month}-${day}`
  const parsed = new Date(`${iso}T12:00:00`)
  if (Number.isNaN(parsed.getTime())) return undefined
  return iso
}

/** Extrai somente os dígitos de um CNPJ/CPF. */
function digitsOnly(text: string): string {
  return text.replace(/\D/g, '')
}

/** Linhas do texto colado. */
function lines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
}

/** Captura o valor após um rótulo ("Rótulo: valor") na mesma linha. */
function labeledValue(search: string[], text: string, labelPattern: RegExp): string | undefined {
  const wanted = search.map(normalize)
  for (const line of lines(text)) {
    const normalized = normalize(line)
    if (!wanted.some((word) => normalized.startsWith(word))) continue
    const match = line.match(labelPattern)
    if (match) return match[1].trim()
  }
  // Fallback: rótulo e valor em linhas diferentes.
  for (const line of lines(text)) {
    const normalized = normalize(line)
    if (!wanted.some((word) => normalized.startsWith(word))) continue
  }
  return undefined
}

/** Extrai o bloco de texto entre dois títulos de seção (exclusivo). */
function sectionBetween(text: string, startPattern: RegExp, endPattern: RegExp): string {
  const all = lines(text)
  let collecting = false
  const collected: string[] = []
  for (const line of all) {
    const normalized = normalize(line)
    if (!collecting && startPattern.test(normalized)) {
      // O título pode trazer o primeiro conteúdo na mesma linha.
      const inline = line.includes(':') ? line.slice(line.indexOf(':') + 1).trim() : ''
      collecting = true
      if (inline) collected.push(inline)
      continue
    }
    if (collecting && endPattern.test(normalized)) break
    if (collecting) collected.push(line)
  }
  return collected.join('\n').trim()
}

/** Captura o restante da linha de um rótulo conhecido (ex.: "Fantasia: X"). */
function afterLabel(text: string, labels: string[]): string | undefined {
  const wanted = labels.map(normalize)
  for (const line of lines(text)) {
    for (const label of wanted) {
      const idx = normalize(line).indexOf(label)
      if (idx < 0) continue
      const value = line
        .slice(idx + label.length)
        .replace(/^[:\s]+/, '')
        .trim()
      if (value) return value
    }
  }
  return undefined
}

/**
 * Cidade e UF a partir de "Cidade/UF: SORRISO / MT" ou "Paulínia - SP".
 */
function parseCityState(text: string): { city?: string; state?: string } {
  const labeled = afterLabel(text, ['cidade/uf', 'cidade / uf'])
  if (labeled) {
    const match = labeled.match(/^(.+?)\s*[/-]\s*([A-Za-z]{2})\b/)
    if (match) {
      return { city: titleCase(match[1]), state: match[2].toUpperCase() }
    }
    return { city: titleCase(labeled) }
  }
  const inline = text.match(/([A-Za-zÀ-ÿ\s.]+?)\s*-\s*([A-Z]{2})\b.*CEP/)
  if (inline) {
    return { city: titleCase(inline[1].trim()), state: inline[2] }
  }
  return {}
}

function titleCase(text: string): string {
  return text
    .toLowerCase()
    .split(/\s+/)
    .map((word) =>
      word.length > 2 ? word.charAt(0).toUpperCase() + word.slice(1) : word.toUpperCase(),
    )
    .join(' ')
}

/** Prioridade sugerida: palavras de parada de produção / urgência. */
function inferPriority(text: string): Priority | undefined {
  const normalized = normalize(text)
  if (/parada de produ(ç|c)(ã|a)o/.test(normalized)) return 'Crítica'
  if (/\bemerg(ê|e)nci|urgente/.test(normalized)) return 'Alta'
  return undefined
}

/**
 * Número da OS no texto do PDF, no formato usado pela Condutiva: "OS 3060",
 * "OS Nº 3060", "OS N° 3.060" ou o Nº do título "RELATÓRIO DE SERVIÇO - Nº 3.060".
 * Devolve SEMPRE "OS xxxx" (ex.: "OS 3060"); indefinido quando nada casa.
 */
export function extractOrderNumber(rawText: string): string | undefined {
  const text = rawText ?? ''
  // 1) "OS" seguido de número (com ou sem Nº/pontos) — caso principal.
  const osMatch = text.match(/\bOS\s*(?:n?[ºo°]\s*)?(\d{1,3}(?:\.\d{3})+|\d{2,7})\b/i)
  if (osMatch) return `OS ${osMatch[1].replace(/\./g, '')}`
  // 2) Fallback: Nº do título do relatório.
  const numeroMatch = text.match(/N[ºo°]\s*(\d{1,3}(?:\.\d{3})+|\d{2,7})\b/i)
  if (numeroMatch) return `OS ${numeroMatch[1].replace(/\./g, '')}`
  return undefined
}

/** Equipamentos citados no texto (padrões Condutiva e instrumentos). */
function findEquipmentMentions(text: string): string[] {
  const patterns = [
    /\b[A-Z]{2,3}-?\d{3,4}\b/g, // RG-5200, CA-1000, CA-1200, SG4200
    /\bPT100\b/gi,
    /\bsonda de umidade\b/gi,
    /\bsensor de umidade\b/gi,
    /\bpainel el(é|e)trico\b/gi,
    /\bsupervis(ó|o)rio\b/gi,
  ]
  const found = new Set<string>()
  for (const pattern of patterns) {
    const matches = text.match(pattern)
    for (const match of matches ?? []) {
      found.add(match.toUpperCase())
    }
  }
  return [...found]
}

/**
 * Faz o parsing do texto de uma OS colada. Nunca lança: campos não
 * reconhecidos ficam indefinidos e viram avisos para a tela.
 */
export function parseOrderText(rawText: string): ParsedOrder {
  const text = rawText ?? ''
  const warnings: string[] = []
  const parsed: ParsedOrder = { equipmentMentions: [], warnings }

  if (!text.trim()) {
    warnings.push('Cole o texto da OS para importar os dados.')
    return parsed
  }

  // Número da OS: "OS 3060", "OS Nº 3060" ou "RELATÓRIO DE SERVIÇO - Nº 3.060".
  // Devolvemos sempre no formato "OS xxxx"; o número bruto fica nos avisos.
  const orderNumber = extractOrderNumber(text)
  if (orderNumber) parsed.orderNumber = orderNumber
  const numberMatch = text.match(/N[ºo°]\s*([\d.]+)/i)
  const osMatch = text.match(/\bOS\s*n?[ºo°]?\s*(\d{2,7})\b/i)
  if (numberMatch) parsed.reportNumber = numberMatch[1].replace(/\./g, '')
  else if (osMatch) parsed.reportNumber = osMatch[1]

  // Contato no cliente e horário de acesso (quando citados).
  const contact = afterLabel(text, ['contato:', 'responsável:'])
  if (contact) parsed.contactName = titleCase(contact)
  const accessHours = afterLabel(text, ['horário de acesso:', 'horario de acesso:'])
  if (accessHours) parsed.accessHours = accessHours
  const segment = afterLabel(text, ['segmento:'])
  if (segment) parsed.segment = segment

  // CNPJ do cliente (não o da Condutiva no cabeçalho: pega o do bloco
  // "Identificação do Cliente", que vem depois no texto).
  const cnpjMatches = [...text.matchAll(/CNPJ:?\s*([\d./-]+)/gi)].map((m) => digitsOnly(m[1]))
  if (cnpjMatches.length > 0) {
    const valid = cnpjMatches.find((value) => value.length === 14)
    if (valid) parsed.cnpj = valid
  }

  // Solicitante / razão social.
  const clientName = afterLabel(text, ['solicitante:', 'nome:'])
  if (clientName) parsed.clientName = clientName

  // Fantasia → nome da planta.
  const fantasia = afterLabel(text, ['fantasia:'])
  if (fantasia) parsed.plantName = titleCase(fantasia)

  // Endereço da planta (o segundo "Endereço:" do texto é o do cliente).
  const addressMatches = [...text.matchAll(/Endere(ç|c)o:?\s*(.+)/gi)].map((m) => m[2].trim())
  if (addressMatches.length > 1) {
    parsed.plantAddress = addressMatches[addressMatches.length - 1]
  } else if (addressMatches.length === 1 && !/Paul[íi]nia/i.test(addressMatches[0])) {
    parsed.plantAddress = addressMatches[0]
  }

  // Bairro.
  const bairro = afterLabel(text, ['bairro:'])
  if (bairro) parsed.plantNeighborhood = titleCase(bairro)

  const { city, state } = parseCityState(text)
  parsed.city = city
  parsed.state = state

  // CEP: pega o último do texto (o da planta, não o do cabeçalho).
  const cepMatches = [...text.matchAll(/CEP:?\s*([\d-]+)/gi)].map((m) => digitsOnly(m[1]))
  if (cepMatches.length > 0) parsed.cep = cepMatches[cepMatches.length - 1]

  // Telefone do contato (último do bloco do cliente).
  const phoneMatches = [...text.matchAll(/(\(\d{2}\)\s?\d{4,5}-?\d{4})/g)].map((m) => m[1])
  if (phoneMatches.length > 1) parsed.phone = phoneMatches[phoneMatches.length - 1]

  // Datas.
  const opened = text.match(/Data abertura:?\s*([\d/.-]+)/i)
  if (opened) {
    parsed.openedAt = toIsoDate(opened[1])
    if (!parsed.openedAt) warnings.push(`Data de abertura não reconhecida: ${opened[1]}.`)
  }
  const delivery = text.match(/Previs(ã|a)o Entrega:?\s*([\d/.-]+)/i)
  if (delivery) {
    parsed.deliveryDate = toIsoDate(delivery[1])
    if (!parsed.deliveryDate) warnings.push(`Previsão de entrega não reconhecida: ${delivery[1]}.`)
  }

  // Técnico responsável.
  const technician = afterLabel(text, ['Técnico Responsável:'])
  if (technician) parsed.technicianName = titleCase(technician)

  // Seções descritivas.
  parsed.description = sectionBetween(
    text,
    /servi(ç|c)o a ser executado/,
    /modelo de execu(ç|c)(ã|a)o|identifica(ç|c)(ã|a)o do cliente|condi(ç|c)(ã|a)o de pagamento/i,
  )
  parsed.executionModel = sectionBetween(
    text,
    /modelo de execu(ç|c)(ã|a)o/,
    /\bmec(â|a)nico\b|\bel(é|e)trico\b|\bpneum(á|a)tico\b/i,
  )
  parsed.sectionsText = sectionBetween(
    text,
    /\bmec(â|a)nico\b|\bel(é|e)trico\b|\bpneum(á|a)tico\b/i,
    /$x^/,
  )

  parsed.equipmentMentions = findEquipmentMentions(text)
  parsed.priority = inferPriority(text)

  // Avisos sobre campos-chave ausentes.
  if (!parsed.cnpj) warnings.push('CNPJ do cliente não encontrado no texto.')
  if (!parsed.clientName) warnings.push('Solicitante (razão social) não encontrado no texto.')
  if (!parsed.openedAt) warnings.push('Data de abertura não encontrada no texto.')
  if (!parsed.deliveryDate) warnings.push('Previsão de entrega não encontrada no texto.')
  if (!parsed.description) warnings.push('Seção "Serviço a ser executado" não encontrada no texto.')

  return parsed
}
