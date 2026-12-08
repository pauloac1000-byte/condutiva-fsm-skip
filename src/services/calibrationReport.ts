/**
 * Laudos de Calibração da OS (um por sensor calibrado).
 *
 * O técnico anexa o PDF do laudo, o texto é extraído client-side (o mesmo
 * extrator dos parsers de importação de OS e do Plantec — sem serviço de IA
 * externo), auto-completa título, informações cadastrais e conclusões num
 * painel de revisão e só grava na OS depois da confirmação do técnico.
 *
 * Formato do PDF (real, da Condutiva):
 * - Título: "Calibração sonda <Ponto> - <Produto>"
 * - "INFORMAÇÕES CADASTRAIS": Empresa, Unidade, Técnico, Data inicial-final,
 *   Equipamentos utilizados, Equipamento referência
 * - "DADOS AMOSTRAIS" (só detectada, não estruturada)
 * - "CONCLUSÕES": Número de amostras, Faixa de Umidade (x% ~ y%), Desvio
 *   Padrão, Incerteza, Parâmetros de calibração (G: | O: | CT:), Garantia de
 *   calibração, Observações
 *
 * Cada campo das conclusões aceita "NA" (não se aplica). Confirmado, o laudo
 * fica travado: correção somente via devolução do Líder Técnico, com
 * justificativa — mesma trava do Relatório de Serviço.
 */
import {
  exampleData,
  type CalibrationNaValue,
  type CalibrationProbeKind,
  type CalibrationProbeTarget,
  type CalibrationReportRecord,
  type ServiceOrder,
  type ServiceReportStatus,
} from '@/data/exampleData'
import {
  PermissionDeniedError,
  canViewOrder,
  currentAccessContext,
  requireOrderMutation,
  type AccessContext,
} from '@/services/accessControl'
import { ValidationError } from '@/services/clientService'
import { extractPdfText } from '@/services/pdfTextExtractor'
import { calibratedSensorsFor, orderDeliverablesService } from '@/services/orderDeliverables'
import { cloneValue, todayKey } from '@/services/serviceUtils'
import { notifyCalibrationReportIssue } from '@/services/alertService'

export type {
  CalibrationNaValue,
  CalibrationProbeKind,
  CalibrationProbeTarget,
  CalibrationReportRecord,
}

export const CALIBRATION_PROBE_KINDS: Array<{ value: CalibrationProbeKind; label: string }> = [
  { value: 'sonda', label: 'Sonda (produto)' },
  { value: 'concreto', label: 'Sonda de concreto' },
]

export const CALIBRATION_PROBE_TARGETS: Array<{ value: CalibrationProbeTarget; label: string }> = [
  { value: 'misturador', label: 'Misturador' },
  { value: 'agregado', label: 'Agregado' },
]

export const CALIBRATION_AGGREGATE_OPTIONS = [
  'Areia fina',
  'Areia grossa',
  'Pó de pedra',
  'Brita 1',
  'Brita 2',
] as const

export const CALIBRATION_METHOD_OPTIONS = ['Gravimétrica', 'Outro'] as const

/* ------------------------------------------------------------------ */
/* Parser do PDF do laudo                                              */
/* ------------------------------------------------------------------ */

/** Resultado da leitura do PDF do laudo (sugestões para o painel de revisão). */
export interface CalibrationReportParse {
  title?: string
  point?: string
  product?: string
  companyName?: string
  unitName?: string
  technicianName?: string
  periodStart?: string
  periodEnd?: string
  equipmentUsed?: string
  referenceEquipment?: string
  samples?: number
  humidityMin?: number
  humidityMax?: number
  stdDeviation?: number
  uncertainty?: number
  gain?: number
  offset?: number
  tempFactor?: number
  warranty?: string
  observations?: string
  /** true quando o PDF não teve texto aproveitável (digitalizado). */
  scanned: boolean
}

function toNumber(raw: string): number | undefined {
  const value = Number.parseFloat(raw.replace(',', '.'))
  return Number.isFinite(value) ? value : undefined
}

/** "20.6% ~ 23.6%" / "20,6% - 23,6%" → { min, max }. */
function parseHumidityRange(raw: string): { min?: number; max?: number } {
  const parts = raw.split(/\s*(?:~|–|—|-|a\s)\s*/)
  const min = parts[0] !== undefined ? toNumber(parts[0]) : undefined
  const max = parts[1] !== undefined ? toNumber(parts[1]) : undefined
  return { min, max }
}

/** "G: 0.760 | O: 2.780 | CT: -0.036" → { gain, offset, tempFactor }. */
function parseParams(raw: string): { gain?: number; offset?: number; tempFactor?: number } {
  const gain = /G:\s*([-+]?\d+(?:[.,]\d+)?)/.exec(raw)?.[1]
  const offset = /O:\s*([-+]?\d+(?:[.,]\d+)?)/.exec(raw)?.[1]
  const tempFactor = /CT:\s*([-+]?\d+(?:[.,]\d+)?)/.exec(raw)?.[1]
  return {
    gain: gain !== undefined ? toNumber(gain) : undefined,
    offset: offset !== undefined ? toNumber(offset) : undefined,
    tempFactor: tempFactor !== undefined ? toNumber(tempFactor) : undefined,
  }
}

/** "Luciano R. Rodrigues Data 29/07/2026 - 31/07/2026" → técnico + período. */
function parseTechnicianLine(raw: string): {
  technicianName?: string
  periodStart?: string
  periodEnd?: string
} {
  const match = /^(.*?)\s+Data\s+([\d/]+)\s*[-–]\s*([\d/]+)/.exec(raw)
  if (!match) return {}
  return {
    technicianName: match[1]?.trim() || undefined,
    periodStart: match[2]?.trim() || undefined,
    periodEnd: match[3]?.trim() || undefined,
  }
}

/**
 * Interpreta o texto extraído do PDF do laudo. Tolerante a quebras de linha
 * e espaçamentos variáveis (o texto sai dos fluxos de conteúdo do PDF).
 * Nunca lança: o que não casar fica indefinido e o técnico preenche.
 */
export function parseCalibrationReportText(text: string): CalibrationReportParse {
  if (!text.trim()) return { scanned: true }
  const flat = text
    .replace(/\r/g, '')
    .replace(/[ \t]+/g, ' ')
    .trim()

  const result: CalibrationReportParse = { scanned: false }

  // Título: primeira linha "Calibração sonda <Ponto> - <Produto>".
  const titleMatch = /Calibra[çc][ãa]o sonda ([^-]+?)\s*-\s*([^\n]+)/.exec(flat)
  if (titleMatch) {
    result.point = titleMatch[1].trim()
    result.product = titleMatch[2].trim()
    result.title = `Calibração sonda ${result.point} - ${result.product}`
  }

  // Cadastrais: cada rótulo seguido do valor até o próximo rótulo conhecido.
  const cadastralLabels = [
    'Empresa',
    'Unidade',
    'Técnico',
    'Equipamentos utilizados',
    'Equipamento referência',
  ]
  let cursor = flat.indexOf('INFORMAÇÕES CADASTRAIS')
  if (cursor < 0) cursor = 0
  const window = flat.slice(cursor, cursor + 2000)
  for (let i = 0; i < cadastralLabels.length; i += 1) {
    const label = cadastralLabels[i]
    const next = cadastralLabels[i + 1]
    const pattern = new RegExp(
      `${label}\\s+(.+?)${next ? `(?=${next}\\b)` : '(?=$|PROCESSO DE CALIBRAÇÃO|DADOS AMOSTRAIS|CONCLUSÕES)'}`,
      's',
    )
    const match = pattern.exec(window)
    if (!match) continue
    const value = match[1].replace(/\n/g, ' ').replace(/\s+/g, ' ').trim()
    if (label === 'Empresa') result.companyName = value || undefined
    if (label === 'Unidade') result.unitName = value || undefined
    if (label === 'Técnico') {
      Object.assign(result, parseTechnicianLine(value))
    }
    if (label === 'Equipamentos utilizados') result.equipmentUsed = value || undefined
    if (label === 'Equipamento referência') result.referenceEquipment = value || undefined
  }

  // Conclusões (a seção pode vir depois de uma quebra de página).
  const conclusions = flat.slice(flat.indexOf('CONCLUSÕES'))
  if (conclusions.includes('CONCLUSÕES')) {
    const samples = /Número de amostras\s+([\d.,]+)/.exec(conclusions)?.[1]
    if (samples) result.samples = toNumber(samples)
    const range = /Faixa de Umidade\s+([\d.,]+)\s*%?\s*~\s*([\d.,]+)/.exec(conclusions)
    if (range) {
      result.humidityMin = toNumber(range[1])
      result.humidityMax = toNumber(range[2])
    }
    const std = /Desvio Padrão\s+([\d.,]+)/.exec(conclusions)?.[1]
    if (std) result.stdDeviation = toNumber(std)
    const uncertainty = /Incerteza\s+([\d.,]+)/.exec(conclusions)?.[1]
    if (uncertainty) result.uncertainty = toNumber(uncertainty)
    const params =
      /Parâmetros de\s+calibração\s+G:\s*([\d.,-]+)\s*\|\s*O:\s*([\d.,-]+)\s*\|\s*CT:\s*([\d.,-]+)/.exec(
        conclusions,
      )
    if (params) {
      result.gain = toNumber(params[1])
      result.offset = toNumber(params[2])
      result.tempFactor = toNumber(params[3])
    }
    const warranty = /Garantia de calibração\s+([^\n]+)/.exec(conclusions)?.[1]
    if (warranty) result.warranty = warranty.trim()
    const observations = /Observações\s+([^\n]+)/.exec(conclusions)?.[1]
    if (observations) result.observations = observations.trim()
  }

  return result
}

/* ------------------------------------------------------------------ */
/* Regras puras                                                        */
/* ------------------------------------------------------------------ */

const MONTHS_ABBR = [
  'jan',
  'fev',
  'mar',
  'abr',
  'mai',
  'jun',
  'jul',
  'ago',
  'set',
  'out',
  'nov',
  'dez',
]

/** "29/07/2026" → "29 jul 2026" (exibição); sem dia/mês válido, devolve a entrada. */
export function formatCalibrationDate(raw?: string): string {
  if (!raw) return ''
  const match = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(raw.trim())
  if (!match) return raw
  const month = Number.parseInt(match[2], 10) - 1
  if (month < 0 || month > 11) return raw
  return `${match[1]} ${MONTHS_ABBR[month]} ${match[3]}`
}

/** Compara a empresa/unidade do laudo com a OS (sem acento, sem caixa). */
function normalized(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim()
}

/** Divergências entre o laudo e a OS (empresa/unidade) — alerta na seção. */
export function calibrationReportWarnings(
  record: Pick<CalibrationReportRecord, 'companyName' | 'unitName'>,
  order: Pick<ServiceOrder, 'clientName' | 'plantName'>,
): string[] {
  const warnings: string[] = []
  if (
    record.companyName &&
    record.companyName.trim().toUpperCase() !== 'NA' &&
    order.clientName &&
    normalized(record.companyName) !== normalized(order.clientName)
  ) {
    warnings.push(
      `A empresa do laudo ("${record.companyName}") não bate com a OS ("${order.clientName}").`,
    )
  }
  if (
    record.unitName &&
    order.plantName &&
    !normalized(order.plantName).includes(normalized(record.unitName)) &&
    !normalized(record.unitName).includes(normalized(order.plantName))
  ) {
    warnings.push(
      `A unidade do laudo ("${record.unitName}") não bate com a OS ("${order.plantName}").`,
    )
  }
  return warnings
}

/** Pontos calibrados na OS que ainda não têm laudo confirmado/anexado. */
export function missingCalibrationReportLabels(order: ServiceOrder): string[] {
  const reports = order.calibrationReports ?? []
  return calibratedSensorsFor(order)
    .filter(
      (sensor) =>
        !reports.some((report) => report.sensorId === sensor.id && report.status !== 'rascunho'),
    )
    .map((sensor) => sensor.label)
}

/* ------------------------------------------------------------------ */
/* Serviço                                                             */
/* ------------------------------------------------------------------ */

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

/** Revalida os avisos de empresa/unidade no momento de confirmar. */
function warningsFor(order: ServiceOrder, record: CalibrationReportRecord): string[] {
  return calibrationReportWarnings(record, order)
}

function naField<T>(value: T | undefined): CalibrationNaValue<T> {
  return value === undefined ? { na: true, value: '' as never } : { na: false, value }
}

export interface CalibrationReportInput {
  sensorId: string
  title: string
  point: string
  product: string
  probeKind: CalibrationProbeKind
  probeTarget?: CalibrationProbeTarget
  aggregateType?: string
  calibrationMethod?: string
  companyName: string
  unitName: string
  technicianName: string
  periodStart?: string
  periodEnd?: string
  equipmentUsed?: string
  referenceEquipment?: string
  samples: CalibrationNaValue<number>
  humidityMin: CalibrationNaValue<number>
  humidityMax: CalibrationNaValue<number>
  stdDeviation: CalibrationNaValue<number>
  uncertainty: CalibrationNaValue<number>
  gain: CalibrationNaValue<number>
  offset: CalibrationNaValue<number>
  tempFactor: CalibrationNaValue<number>
  warranty: CalibrationNaValue
  observations: CalibrationNaValue
  fileName?: string
}

/** Preenche o rascunho do laudo a partir do parse do PDF (sugestões). */
export function draftFromParse(
  order: ServiceOrder,
  sensorId: string,
  parse: CalibrationReportParse,
  fileName?: string,
): CalibrationReportInput {
  const sensor = calibratedSensorsFor(order).find((item) => item.id === sensorId)
  const point = parse.point ?? ''
  const product = parse.product ?? order.product?.trim() ?? ''
  return {
    sensorId,
    title: parse.title ?? `Calibração sonda ${point}${product ? ` - ${product}` : ''}`,
    point,
    product,
    probeKind: 'sonda',
    companyName: parse.companyName ?? order.clientName ?? '',
    unitName: parse.unitName ?? order.plantName ?? '',
    technicianName: parse.technicianName ?? '',
    periodStart: parse.periodStart,
    periodEnd: parse.periodEnd,
    equipmentUsed: parse.equipmentUsed,
    referenceEquipment: parse.referenceEquipment,
    samples: naField(parse.samples),
    humidityMin: naField(parse.humidityMin),
    humidityMax: naField(parse.humidityMax),
    stdDeviation: naField(parse.stdDeviation),
    uncertainty: naField(parse.uncertainty),
    gain: naField(parse.gain),
    offset: naField(parse.offset),
    tempFactor: naField(parse.tempFactor),
    warranty: parse.warranty ? { na: false, value: parse.warranty } : { na: true, value: '' },
    observations: parse.observations
      ? { na: false, value: parse.observations }
      : { na: true, value: '' },
    fileName,
  }
}

function validateInput(input: CalibrationReportInput): void {
  if (!input.sensorId?.trim()) throw new ValidationError('Sensor do laudo não identificado.')
  if (!input.title.trim()) throw new ValidationError('Informe o título do laudo.')
  if (!input.companyName.trim()) throw new ValidationError('Informe a empresa do laudo.')
  if (!input.technicianName.trim()) throw new ValidationError('Informe o técnico do laudo.')
  if (input.probeKind === 'concreto') {
    if (!input.probeTarget) {
      throw new ValidationError('Informe o alvo da sonda de concreto (misturador ou agregado).')
    }
    if (input.probeTarget === 'agregado' && !input.aggregateType?.trim()) {
      throw new ValidationError('Informe qual agregado (areia fina, areia grossa, pó de pedra…).')
    }
  }
}

export const calibrationReportService = {
  /** Laudos da OS (qualquer perfil que vê a OS). */
  async list(orderId: string): Promise<CalibrationReportRecord[]> {
    await simulateLatencySafe()
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    return cloneValue(order.calibrationReports ?? [])
  },

  /**
   * Lê o PDF anexado e devolve o rascunho para o painel de revisão. Nada é
   * gravado na OS aqui — só na confirmação.
   */
  async draftFromFile(
    orderId: string,
    sensorId: string,
    file: File,
  ): Promise<CalibrationReportInput> {
    await simulateLatencySafe()
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    if (!calibratedSensorsFor(order).some((sensor) => sensor.id === sensorId)) {
      throw new ValidationError('Sensor sem laudo exigido nesta ordem.')
    }
    const extraction = await extractPdfText(file)
    if (extraction.scanned || extraction.charCount < 40) {
      throw new ValidationError(
        'Não foi possível ler o texto do PDF (parece digitalizado). Preencha os campos manualmente.',
      )
    }
    const parse = parseCalibrationReportText(extraction.text)
    if (parse.scanned) {
      throw new ValidationError(
        'Não foi possível ler o texto do PDF. Preencha os campos manualmente.',
      )
    }
    return draftFromParse(order, sensorId, parse, file.name)
  },

  /** Confirma o laudo: grava na OS, anexa o entregável e alerta divergências. */
  async confirm(orderId: string, input: CalibrationReportInput): Promise<ServiceOrder> {
    await simulateLatencySafe()
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    requireOrderMutation(context, order, 'anexar laudos de calibração em')
    validateInput(input)
    const now = new Date().toISOString()
    const record: CalibrationReportRecord = {
      id: `${orderId}-LC-${Date.now()}`,
      sensorId: input.sensorId,
      sensorLabel:
        calibratedSensorsFor(order).find((sensor) => sensor.id === input.sensorId)?.label ??
        input.title,
      title: input.title.trim(),
      point: input.point.trim(),
      product: input.product.trim(),
      probeKind: input.probeKind,
      probeTarget: input.probeTarget,
      aggregateType: input.aggregateType?.trim() || undefined,
      calibrationMethod: input.calibrationMethod?.trim() || undefined,
      companyName: input.companyName.trim(),
      unitName: input.unitName.trim(),
      technicianName: input.technicianName.trim(),
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      equipmentUsed: input.equipmentUsed?.trim() || undefined,
      referenceEquipment: input.referenceEquipment?.trim() || undefined,
      samples: input.samples,
      humidityMin: input.humidityMin,
      humidityMax: input.humidityMax,
      stdDeviation: input.stdDeviation,
      uncertainty: input.uncertainty,
      gain: input.gain,
      offset: input.offset,
      tempFactor: input.tempFactor,
      warranty: input.warranty,
      observations: input.observations,
      fileName: input.fileName,
      status: 'confirmado',
      confirmedBy: context.userName,
      confirmedAt: now,
      createdAt: now,
      createdBy: context.userName,
      warnings: [],
    }
    const warnings = warningsFor(order, record)
    record.warnings = warnings
    const reports = (order.calibrationReports ??= [])
    const existing = reports.findIndex((item) => item.sensorId === input.sensorId)
    if (existing >= 0) reports.splice(existing, 1)
    reports.push(record)
    appendHistory(order, `anexou e confirmou o laudo "${record.title}"`, context.userName)
    if (warnings.length > 0) {
      notifyCalibrationReportIssue(order.id, record.title, warnings)
    }
    // Entregável correspondente no quadro (mesma chave "laudo:<id>").
    await orderDeliverablesService.attachItem(
      orderId,
      input.sensorId,
      input.fileName || record.title,
    )
    return cloneValue(order)
  },

  /** Salva o rascunho sem confirmar (fica como rascunho editável). */
  async saveDraft(orderId: string, input: CalibrationReportInput): Promise<ServiceOrder> {
    await simulateLatencySafe()
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    requireOrderMutation(context, order, 'salvar laudos de calibração em')
    validateInput(input)
    const now = new Date().toISOString()
    const record: CalibrationReportRecord = {
      id: `${orderId}-LC-${Date.now()}`,
      sensorId: input.sensorId,
      sensorLabel:
        calibratedSensorsFor(order).find((sensor) => sensor.id === input.sensorId)?.label ??
        input.title,
      title: input.title.trim(),
      point: input.point.trim(),
      product: input.product.trim(),
      probeKind: input.probeKind,
      probeTarget: input.probeTarget,
      aggregateType: input.aggregateType?.trim() || undefined,
      calibrationMethod: input.calibrationMethod?.trim() || undefined,
      companyName: input.companyName.trim(),
      unitName: input.unitName.trim(),
      technicianName: input.technicianName.trim(),
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
      equipmentUsed: input.equipmentUsed?.trim() || undefined,
      referenceEquipment: input.referenceEquipment?.trim() || undefined,
      samples: input.samples,
      humidityMin: input.humidityMin,
      humidityMax: input.humidityMax,
      stdDeviation: input.stdDeviation,
      uncertainty: input.uncertainty,
      gain: input.gain,
      offset: input.offset,
      tempFactor: input.tempFactor,
      warranty: input.warranty,
      observations: input.observations,
      fileName: input.fileName,
      status: 'rascunho',
      createdAt: now,
      createdBy: context.userName,
      warnings: warningsFor(order, {
        companyName: input.companyName,
        unitName: input.unitName,
      } as CalibrationReportRecord),
    }
    const reports = (order.calibrationReports ??= [])
    const existing = reports.findIndex((item) => item.sensorId === input.sensorId)
    if (existing >= 0) reports.splice(existing, 1)
    reports.push(record)
    appendHistory(order, `salvou o rascunho do laudo "${record.title}"`, context.userName)
    return cloneValue(order)
  },

  /**
   * Devolve o laudo confirmado para correção, com justificativa. Alçada
   * exclusiva do Líder Técnico (a mesma trava do Relatório de Serviço).
   */
  async returnReport(orderId: string, recordId: string, reason: string): Promise<ServiceOrder> {
    await simulateLatencySafe()
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    requireOrderMutation(context, order, 'devolver laudos de calibração de')
    if (context.profile !== 'lider') {
      throw new PermissionDeniedError('Apenas o Líder Técnico pode devolver um laudo confirmado.')
    }
    const trimmed = reason.trim()
    if (!trimmed) throw new ValidationError('Informe a justificativa da devolução.')
    const reports = (order.calibrationReports ??= [])
    const record = reports.find((item) => item.id === recordId)
    if (!record) throw new ValidationError('Laudo não encontrado nesta ordem.')
    record.status = 'devolvido'
    record.returnReason = trimmed
    record.returnedBy = context.userName
    record.returnedAt = new Date().toISOString()
    appendHistory(order, `devolveu o laudo "${record.title}": ${trimmed}`, context.userName)
    return cloneValue(order)
  },
}

/** Latência simulada tolerante a ambientes sem window (testes/build). */
async function simulateLatencySafe(): Promise<void> {
  try {
    const { simulateLatency } = await import('@/services/serviceUtils')
    await simulateLatency()
  } catch {
    // sem latência
  }
}

/** Data de hoje no formato da OS (aaaammdd), para numeração/IDs locais. */
export function calibrationTodayKey(): string {
  return todayKey()
}

/** Status do laudo na exibição (mesmos rótulos do RS). */
export function calibrationStatusLabel(status: ServiceReportStatus): string {
  if (status === 'confirmado') return 'Confirmado'
  if (status === 'devolvido') return 'Devolvido'
  return 'Rascunho'
}
