/**
 * Relatório de Serviço (RS) da OS: numeração RS-AAAA-0001, geração a partir
 * do que o técnico registrou na OS (cabeçalho automático, sem digitação),
 * importação de relatório feito no Plantec (PDF do dispositivo, também
 * offline via fila do IndexedDB) e trava de edição: após o técnico confirmar,
 * o técnico não edita mais — correção apenas por devolução do Líder Técnico,
 * com justificativa, liberando nova versão.
 *
 * Ao confirmar, o RS é anexado ao entregável "Relatório de serviço" do quadro
 * de Entregáveis (orderDeliverablesService.attachItem) — nenhum status da OS
 * é alterado aqui.
 */
import { exampleData } from '@/data/demoData'
import {
  type ReportFigure,
  type ReportJournalDay,
  type ReportJournalEntry,
  type ReportTimeType,
  type ServiceOrder,
  type ServiceReportModel,
} from '@/services/domainTypes'
import {
  PermissionDeniedError,
  canViewOrder,
  currentAccessContext,
  requireOrderMutation,
  type AccessContext,
} from '@/services/accessControl'
import { ValidationError } from '@/services/clientService'
import { orderDeliverablesService } from '@/services/orderDeliverables'
import { extractPdfText } from '@/services/pdfTextExtractor'
import { cloneValue, simulateLatency, todayKey } from '@/services/serviceUtils'

export type { ReportFigure, ReportJournalDay, ReportJournalEntry, ServiceReportModel }

/** Tipos de tempo do diário, na ordem dos modelos Condutiva. */
export const REPORT_TIME_TYPES: ReportTimeType[] = [
  'deslocamento',
  'integração e espera do cliente',
  'execução',
]

/** Rótulos de exibição dos tipos de tempo. */
export const REPORT_TIME_LABELS: Record<ReportTimeType, string> = {
  deslocamento: 'Deslocamento',
  'integração e espera do cliente': 'Integração e espera do cliente',
  execução: 'Execução',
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

/** Numeração RS-AAAA-0001: ano corrente + sequencial por ano entre todas as OS. */
function nextReportNumber(): string {
  const year = new Date().getFullYear()
  let max = 0
  for (const order of exampleData.orders) {
    const match = order.serviceReport?.number.match(/^RS-(\d{4})-(\d+)$/)
    if (match && Number(match[1]) === year) max = Math.max(max, Number(match[2]))
  }
  return `RS-${year}-${String(max + 1).padStart(4, '0')}`
}

/** Cabeçalho automático, SEM digitação: sempre recalculado da própria OS. */
function headerFromOrder(
  order: ServiceOrder,
  userName: string,
): Pick<
  ServiceReportModel,
  | 'title'
  | 'clientName'
  | 'plantName'
  | 'periodStart'
  | 'periodEnd'
  | 'technicianName'
  | 'orderNumber'
> {
  const technician = order.technicianId
    ? exampleData.team.find((member) => member.id === order.technicianId)
    : undefined
  return {
    title: order.type,
    clientName: order.clientName?.trim() || '—',
    plantName: order.plantName?.trim() || order.location,
    periodStart: order.scheduledAt?.slice(0, 10) ?? order.openedAt.slice(0, 10),
    periodEnd: order.deadline,
    technicianName: technician?.name ?? userName,
    orderNumber: order.id,
  }
}

/**
 * Equipamentos da OS para o relatório: controlador com a versão do programa
 * e sensores por ponto de instalação, com modelo e número de série.
 */
function equipmentForOrder(order: ServiceOrder): string[] {
  const out: string[] = []
  const asset = order.assetId
    ? exampleData.assets.find((item) => item.id === order.assetId)
    : undefined
  if (asset && (asset.type === 'Controlador' || asset.programVersion)) {
    out.push(
      `Controlador ${asset.model} — versão do programa: ${asset.programVersion ?? 'não informada'} (nº de série ${asset.serialNumber})`,
    )
  }
  const sensors = exampleData.assets.filter(
    (item) => item.type === 'Sensor de Umidade' && item.controllerId === order.assetId,
  )
  if (asset?.type === 'Sensor de Umidade') {
    sensors.unshift(asset)
  }
  for (const sensor of sensors) {
    const point = sensor.installationPoint?.trim()
    out.push(
      `Sensor ${sensor.model} (nº de série ${sensor.serialNumber})${point ? ` — ponto: ${point}` : ''}`,
    )
  }
  if (out.length === 0 && asset) {
    out.push(`${asset.type} ${asset.model} (nº de série ${asset.serialNumber})`)
  }
  return out
}

/** Diário inicial: um dia por data de execução/agendamento já registrada na OS. */
function draftJournal(order: ServiceOrder): ReportJournalDay[] {
  const dates = new Set<string>()
  if (order.scheduledAt) dates.add(order.scheduledAt.slice(0, 10))
  for (const entry of order.history) {
    if (/execu/i.test(entry.event)) dates.add(entry.date.slice(0, 10))
  }
  if (dates.size === 0) dates.add(todayKey())
  return [...dates].sort().map((date, index) => ({
    id: `dj-${index + 1}-${date}`,
    date,
    entries: [
      {
        id: `dj-${index + 1}-e1`,
        description: 'Execução dos serviços em campo',
        timeType: 'execução' as ReportTimeType,
      },
    ],
  }))
}

/** Validação do conteúdo do RS antes de salvar/confirmar. */
function validateReport(report: ServiceReportModel): void {
  if (!/^RS-\d{4}-\d{4}$/.test(report.number)) {
    throw new ValidationError('Numeração do RS inválida (esperado RS-AAAA-0001).')
  }
  if (report.status !== 'rascunho' && report.status !== 'devolvido') {
    throw new ValidationError('Somente rascunho ou devolvido podem ser editados.')
  }
  if (report.journal.length === 0) {
    throw new ValidationError('Inclua ao menos um dia no diário do relatório.')
  }
  for (const day of report.journal) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day.date)) {
      throw new ValidationError('Há um dia do diário sem data válida.')
    }
    if (day.entries.length === 0 || day.entries.some((entry) => !entry.description.trim())) {
      throw new ValidationError('Todo dia do diário precisa de ao menos um registro preenchido.')
    }
  }
  for (const figure of report.figures) {
    if (!figure.caption.trim()) {
      throw new ValidationError('Toda figura do relatório precisa de legenda (Fig.N).')
    }
  }
}

/* ------------------------------------------------------------------ */
/* Parser do relatório Plantec (texto extraído do PDF)                 */
/* ------------------------------------------------------------------ */

export interface PlantecParseResult {
  title?: string
  journal: ReportJournalDay[]
  figures: ReportFigure[]
  clientConsiderations?: string
  signerName?: string
  signerRole?: string
  /** true quando o texto parece um relatório reconhecível. */
  matched: boolean
}

function timeTypeFor(text: string): ReportTimeType {
  const lower = text.toLowerCase()
  if (lower.includes('desloc')) return 'deslocamento'
  if (lower.includes('espera') || lower.includes('integra')) return 'integração e espera do cliente'
  return 'execução'
}

function isoFromBR(br: string): string {
  const [day, month, year] = br.split('/')
  return `${year}-${month}-${day}`
}

/**
 * Interpreta o texto extraído do PDF do Plantec: dias do diário a partir de
 * datas dd/MM/aaaa, registros como entradas (tipo de tempo inferido do texto),
 * figuras "Fig.N: legenda" e o bloco de considerações do cliente.
 */
export function parsePlantecReport(text: string): PlantecParseResult {
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
  const journal: ReportJournalDay[] = []
  const figures: ReportFigure[] = []
  const considerations: string[] = []
  let title: string | undefined
  let signerName: string | undefined
  let signerRole: string | undefined
  let inConsiderations = false

  for (const line of lines) {
    if (/considera/i.test(line)) {
      inConsiderations = true
      continue
    }
    if (inConsiderations) {
      considerations.push(line)
      continue
    }
    const dateMatch = line.match(/^(\d{2}\/\d{2}\/\d{4})/)
    if (dateMatch) {
      const day: ReportJournalDay = {
        id: `pj-${journal.length + 1}-${dateMatch[1]}`,
        date: isoFromBR(dateMatch[1]),
        entries: [],
      }
      const rest = line
        .slice(dateMatch[1].length)
        .replace(/^[\s()\u2013\u2014-]+/, '')
        .replace(/\)$/, '')
        .trim()
      if (rest) {
        day.entries.push({
          id: `pj-${journal.length + 1}-e1`,
          description: rest,
          timeType: timeTypeFor(rest),
        })
      }
      journal.push(day)
      continue
    }
    const figureMatch = line.match(/^Fig\.?\s*(\d+)\s*[:.-]?\s*(.+)$/i)
    if (figureMatch) {
      figures.push({ id: `pf-${figureMatch[1]}`, caption: figureMatch[2].trim() })
      continue
    }
    const nameMatch = line.match(/^(?:nome|respons[áa]vel)\s*[:-]\s*(.+)$/i)
    if (nameMatch && !signerName) {
      signerName = nameMatch[1].trim()
      continue
    }
    const roleMatch = line.match(/^(?:cargo|fun[çc][ãa]o)\s*[:-]\s*(.+)$/i)
    if (roleMatch && !signerRole) {
      signerRole = roleMatch[1].trim()
      continue
    }
    if (!title && /relat[óo]rio de servi/i.test(line)) {
      title = line
      continue
    }
    if (journal.length > 0) {
      const day = journal[journal.length - 1]
      day.entries.push({
        id: `pj-${journal.length}-e${day.entries.length + 1}`,
        description: line,
        timeType: timeTypeFor(line),
      })
    }
  }

  return {
    title,
    journal,
    figures,
    clientConsiderations: considerations.length > 0 ? considerations.join('\n') : undefined,
    signerName,
    signerRole,
    matched: Boolean(title) || journal.length > 0 || figures.length > 0,
  }
}

export const serviceReportService = {
  /** RS atual da OS (ou null quando ainda não existe). */
  async get(orderId: string): Promise<ServiceReportModel | null> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    return order.serviceReport ? cloneValue(order.serviceReport) : null
  },

  /**
   * Gera (ou reabre) o rascunho do RS a partir dos registros da OS. Cabeçalho
   * automático: título, cliente, unidade, período, técnico, nº da OS,
   * atividades e equipamentos (controlador com versão do programa, sensores
   * por ponto com modelo e nº de série). Idempotente: se já existe rascunho
   * ou devolvido, devolve o mesmo; se está confirmado, recusa.
   */
  async generateDraft(orderId: string): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    requireOrderMutation(context, order, 'gerar o Relatório de Serviço em')
    const existing = order.serviceReport
    if (existing?.status === 'confirmado') {
      throw new ValidationError(
        'O RS desta OS já está confirmado. Solicite ao Líder Técnico a devolução para correção.',
      )
    }
    if (!existing) {
      order.serviceReport = {
        number: nextReportNumber(),
        source: 'gerado',
        ...headerFromOrder(order, context.userName),
        activities: order.activities ? [...order.activities] : [],
        equipment: equipmentForOrder(order),
        journal: draftJournal(order),
        figures: [],
        status: 'rascunho',
      }
      appendHistory(
        order,
        `gerou o Relatório de Serviço ${order.serviceReport.number} a partir dos registros da OS`,
        context.userName,
      )
    }
    return cloneValue(order)
  },

  /**
   * Monta o rascunho a partir do PDF do Plantec SEM gravar (usado offline:
   * o rascunho segue na fila do IndexedDB e é gravado na sincronização).
   */
  async buildImportDraft(orderId: string, file: File): Promise<ServiceReportModel> {
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    const extraction = await extractPdfText(file)
    if (extraction.scanned || extraction.charCount < 30) {
      throw new ValidationError(
        'O PDF não tem texto legível (parece digitalizado). Use a versão com texto do Plantec ou gere o RS pela OS.',
      )
    }
    const parsed = parsePlantecReport(extraction.text)
    if (!parsed.matched) {
      throw new ValidationError(
        'Não foi possível identificar o relatório no arquivo. Confira se é o PDF gerado pelo Plantec.',
      )
    }
    const existing = order.serviceReport
    const header = headerFromOrder(order, context.userName)
    const draft: ServiceReportModel = {
      number: existing?.number ?? nextReportNumber(),
      source: 'plantec',
      importFileName: file.name,
      ...header,
      title: parsed.title ?? header.title,
      activities: order.activities ? [...order.activities] : [],
      equipment: equipmentForOrder(order),
      journal: parsed.journal,
      figures: parsed.figures,
      status: 'rascunho',
    }
    if (parsed.clientConsiderations) draft.clientConsiderations = parsed.clientConsiderations
    if (parsed.signerName) draft.signerName = parsed.signerName
    if (parsed.signerRole) draft.signerRole = parsed.signerRole
    return draft
  },

  /**
   * Importa o relatório Plantec (PDF do dispositivo do técnico, PC ou celular)
   * como rascunho da OS. A importação exige aprovação: o técnico só confirma
   * depois de revisar o painel.
   */
  async importFromPlantec(orderId: string, file: File): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    requireOrderMutation(context, order, 'importar relatório em')
    const existing = order.serviceReport
    if (existing?.status === 'confirmado') {
      throw new ValidationError(
        'O RS desta OS já está confirmado. Solicite ao Líder Técnico a devolução para correção.',
      )
    }
    const draft = await this.buildImportDraft(orderId, file)
    order.serviceReport = draft
    appendHistory(
      order,
      `importou o relatório do Plantec (${file.name}) como rascunho do ${draft.number}`,
      context.userName,
    )
    return cloneValue(order)
  },

  /**
   * Grava o rascunho editado no painel de revisão. O cabeçalho é sempre
   * recalculado da OS (sem digitação) e a numeração é preservada.
   */
  async saveDraft(orderId: string, report: ServiceReportModel): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    requireOrderMutation(context, order, 'editar o RS de')
    const current = order.serviceReport
    if (!current) throw new ValidationError('Gere ou importe o RS antes de salvar.')
    if (current.status === 'confirmado') {
      throw new ValidationError(
        'O RS confirmado não pode ser editado pelo técnico; solicite a devolução ao Líder Técnico.',
      )
    }
    validateReport({ ...report, number: current.number })
    order.serviceReport = {
      ...cloneValue(report),
      number: current.number,
      ...headerFromOrder(order, context.userName),
    }
    appendHistory(order, `atualizou o rascunho do RS ${current.number}`, context.userName)
    return cloneValue(order)
  },

  /**
   * Confirma o RS: trava a edição do técnico e anexa o entregável
   * "Relatório de serviço" no quadro de Entregáveis.
   */
  async confirm(orderId: string, report: ServiceReportModel): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    const order = findOrder(orderId, context)
    requireOrderMutation(context, order, 'confirmar o RS de')
    const current = order.serviceReport
    if (!current) throw new ValidationError('Gere ou importe o RS antes de confirmar.')
    if (current.status === 'confirmado') {
      throw new ValidationError('Este RS já está confirmado.')
    }
    validateReport({ ...report, number: current.number })
    const confirmed: ServiceReportModel = {
      ...cloneValue(report),
      number: current.number,
      ...headerFromOrder(order, context.userName),
      status: 'confirmado',
      confirmedBy: context.userName,
      confirmedAt: new Date().toISOString(),
      returnReason: undefined,
      returnedBy: undefined,
      returnedAt: undefined,
    }
    order.serviceReport = confirmed
    appendHistory(order, `confirmou o Relatório de Serviço ${confirmed.number}`, context.userName)
    try {
      await orderDeliverablesService.attachItem(orderId, 'relatorio', `RS ${confirmed.number}`)
    } catch {
      // Entregável já anexado/validado: a confirmação do RS não falha por isso.
    }
    return cloneValue(order)
  },

  /**
   * Devolve o RS confirmado para correção, com justificativa. Alçada
   * EXCLUSIVA do Líder Técnico; a devolução libera nova versão para o técnico.
   */
  async returnReport(orderId: string, reason: string): Promise<ServiceOrder> {
    await simulateLatency()
    const context = currentAccessContext()
    if (context.profile !== 'lider') {
      throw new PermissionDeniedError('Apenas o Líder Técnico pode devolver o RS para correção.')
    }
    const order = findOrder(orderId, context)
    const report = order.serviceReport
    if (!report) throw new ValidationError('Esta OS ainda não tem Relatório de Serviço.')
    if (report.status !== 'confirmado') {
      throw new ValidationError('Só é possível devolver um RS confirmado.')
    }
    const trimmed = reason.trim()
    if (!trimmed) throw new ValidationError('Informe a justificativa da devolução.')
    report.status = 'devolvido'
    report.returnReason = trimmed
    report.returnedBy = context.userName
    report.returnedAt = new Date().toISOString()
    appendHistory(
      order,
      `devolveu o RS ${report.number} para correção: ${trimmed}`,
      context.userName,
    )
    return cloneValue(order)
  },

  /**
   * Grava na OS o rascunho importado OFFLINE, na sincronização da fila
   * (offlineService). Não altera status da OS e preserva RS confirmado.
   */
  async applyOfflineDraft(orderId: string, draft: ServiceReportModel, by: string): Promise<void> {
    const order = exampleData.orders.find((item) => item.id === orderId)
    if (!order) throw new Error(`Ordem ${orderId} não encontrada para sincronizar o RS.`)
    const existing = order.serviceReport
    if (existing?.status === 'confirmado') return
    order.serviceReport = {
      ...cloneValue(draft),
      number: existing?.number ?? nextReportNumber(),
      status: 'rascunho',
      ...headerFromOrder(order, by),
    }
    appendHistory(
      order,
      `importou o relatório do Plantec (offline) como rascunho do ${order.serviceReport.number}`,
      by,
    )
  },
}
