/**
 * Gerador de PDF do Relatório de Serviço (RS) — 100% offline, no navegador,
 * sem dependências novas: o PDF é montado byte a byte (páginas A4 595x842pt),
 * fontes padrão Helvetica e linhas desenhadas com retângulos.
 *
 * Segue a ordem e os títulos dos modelos Condutiva: cabeçalho da tabela
 * inicial (cliente, unidade, técnico, nº da OS…), diário em blocos por dia
 * ("29/07/2026 (Quarta-feira)") com tipo de tempo marcado por registro, fotos
 * como figuras numeradas com legenda ("Fig.1: ..."), página final com
 * Considerações do cliente, Nome, Cargo/Função e Assinatura; rodapé em todas
 * as páginas com o endereço da Condutiva (Paulínia) e "Página X de Y".
 */
import type { ServiceReportModel } from '@/data/exampleData'
import { REPORT_TIME_LABELS } from '@/services/serviceReport'

/** Endereço da Condutiva no rodapé de todas as páginas. */
export const CONDUTIVA_FOOTER =
  'Condutiva FSM · Rodovia Luís Carlos Berri, 750 — Distrito Industrial, Paulínia/SP'

/** Dias da semana em pt-BR para o diário (0 = domingo). */
const WEEKDAYS = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
] as const

const PAGE_W = 595
const PAGE_H = 842
const MARGIN_X = 48
const MARGIN_TOP = 56
const MARGIN_BOTTOM = 72
const LINE = 14
const CONTENT_W = PAGE_W - MARGIN_X * 2

function latin(s: string): string {
  return s.replace(/[\r\n]+/g, ' ')
}

/** Codifica texto em WinAnsi (Latin-1), para fontes padrão do PDF. */
function toWinAnsi(s: string): string {
  let out = ''
  for (const char of s) {
    const code = char.codePointAt(0) ?? 0
    if (code <= 0xff) {
      out += char
    } else {
      // Fora do Latin-1: caractere de substituição para não corromper o PDF.
      out += '?'
    }
  }
  return out
}

function esc(s: string): string {
  return toWinAnsi(latin(s)).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)')
}

/** Data AAAA-MM-DD → "29/07/2026 (Quarta-feira)". */
export function journalDayLabel(date: string): string {
  const [y, m, d] = date.split('-').map(Number)
  const weekday = WEEKDAYS[new Date(y, (m ?? 1) - 1, d ?? 1).getDay()]
  return `${String(d).padStart(2, '0')}/${String(m).padStart(2, '0')}/${y} (${weekday})`
}

/** Quebra um texto em linhas que cabem em maxChars colunas. */
function wrap(text: string, maxChars: number): string[] {
  const words = latin(text).split(/\s+/).filter(Boolean)
  const lines: string[] = []
  let current = ''
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word
    if (candidate.length > maxChars && current) {
      lines.push(current)
      current = word
    } else {
      current = candidate
    }
  }
  if (current) lines.push(current)
  return lines.length > 0 ? lines : ['']
}

type Op =
  | { kind: 'text'; x: number; y: number; text: string; size: number; bold: boolean }
  | { kind: 'rect'; x: number; y: number; w: number; h: number }

class PdfBuilder {
  private pages: Op[][] = []
  private current: Op[] = []
  private cursorY = MARGIN_TOP

  private newPage(): void {
    this.pages.push(this.current)
    this.current = []
    this.cursorY = MARGIN_TOP
  }

  space(amount = LINE): void {
    this.cursorY += amount
    if (this.cursorY > PAGE_H - MARGIN_BOTTOM) this.newPage()
  }

  ensure(amount: number): void {
    if (this.cursorY + amount > PAGE_H - MARGIN_BOTTOM) this.newPage()
  }

  text(
    text: string,
    opts: { bold?: boolean; size?: number; indent?: number; gap?: number } = {},
  ): void {
    const size = opts.size ?? 10
    const indent = opts.indent ?? 0
    const maxChars = Math.floor((CONTENT_W - indent) / (size * 0.5))
    for (const line of wrap(text, maxChars)) {
      this.ensure(size + 4)
      this.current.push({
        kind: 'text',
        x: MARGIN_X + indent,
        y: this.cursorY,
        text: line,
        size,
        bold: opts.bold ?? false,
      })
      this.cursorY += LINE * (size / 10)
    }
    if (opts.gap) this.cursorY += opts.gap
    if (this.cursorY > PAGE_H - MARGIN_BOTTOM) this.newPage()
  }

  heading(text: string): void {
    this.space(8)
    this.ensure(LINE * 2 + 8)
    this.current.push({ kind: 'rect', x: MARGIN_X, y: this.cursorY, w: CONTENT_W, h: 0.6 })
    this.current.push({
      kind: 'text',
      x: MARGIN_X,
      y: this.cursorY + 12,
      text,
      size: 11,
      bold: true,
    })
    this.cursorY += LINE + 12
    if (this.cursorY > PAGE_H - MARGIN_BOTTOM) this.newPage()
  }

  /** Figura numerada; caixa cinza + legenda (imagem embutida fica p/ versão futura). */
  figure(caption: string, index: number): void {
    this.ensure(60)
    this.current.push({ kind: 'rect', x: MARGIN_X, y: this.cursorY, w: 160, h: 40 })
    this.current.push({
      kind: 'text',
      x: MARGIN_X + 6,
      y: this.cursorY + 24,
      text: '(foto anexada na OS)',
      size: 8,
      bold: false,
    })
    this.cursorY += 48
    this.text(`Fig.${index}: ${caption}`, { size: 9, indent: 4 })
  }

  build(): string {
    if (this.current.length > 0 || this.pages.length === 0) {
      this.pages.push(this.current)
    }
    const pageCount = this.pages.length
    // Objeto 1: Catalog; 2: Pages; 3..c: Contents; depois Pages, fontes.
    const fontRegularObj = 3 + pageCount
    const fontBoldObj = fontRegularObj + 1
    const contents: string[] = this.pages.map((ops, pageIndex) => {
      let stream = ''
      for (const op of ops) {
        if (op.kind === 'text') {
          const font = op.bold ? '/F2' : '/F1'
          stream += `BT ${font} ${op.size} Tf 1 0 0 1 ${op.x} ${PAGE_H - op.y} Tm (${esc(op.text)}) Tj ET\n`
        } else {
          stream += `0.7 0.7 0.7 RG ${op.x} ${PAGE_H - op.y - op.h} ${op.w} ${op.h} re S\n`
        }
      }
      // Rodapé: endereço da Condutiva + "Página X de Y" em TODAS as páginas.
      const footerY = 30
      stream += `BT /F1 8 Tf 1 0 0 1 ${MARGIN_X} ${footerY} Tm (${esc(CONDUTIVA_FOOTER)}) Tj ET\n`
      const pageLabel = `Página ${pageIndex + 1} de ${pageCount}`
      const labelX = PAGE_W - MARGIN_X - pageLabel.length * 4.4
      stream += `BT /F1 8 Tf 1 0 0 1 ${labelX} ${footerY} Tm (${esc(pageLabel)}) Tj ET\n`
      return stream
    })

    let pdf = '%PDF-1.4\n'
    const offsets: number[] = []
    const addObject = (body: string): void => {
      offsets.push(pdf.length)
      pdf += `${offsets.length} 0 obj\n${body}\nendobj\n`
    }

    addObject('<< /Type /Catalog /Pages 2 0 R >>')
    addObject(
      `<< /Type /Pages /Count ${pageCount} /Kids [${this.pages
        .map((_, i) => `${3 + i} 0 R`)
        .join(' ')}] >>`,
    )
    for (const stream of contents) {
      addObject(`<< /Length ${stream.length} >>\nstream\n${stream}endstream`)
    }
    addObject('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>')
    addObject(
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    )

    const xrefStart = pdf.length
    pdf += `xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`
    for (const offset of offsets) {
      pdf += `${String(offset).padStart(10, '0')} 00000 n \n`
    }
    pdf += `trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R >>\nstartxref\n${xrefStart}\n%%EOF`
    return pdf
  }
}

/**
 * Gera o PDF do RS (texto pronto para virar bytes) para baixar no navegador,
 * offline.
 */
export function buildServiceReportPdf(report: ServiceReportModel): Uint8Array {
  const pdf = new PdfBuilder()

  // ---- Tabela/cabeçalho inicial ------------------------------------------
  pdf.text(`RELATÓRIO DE SERVIÇO — ${report.number}`, { bold: true, size: 14, gap: 4 })
  pdf.text(report.title, { bold: true, size: 12, gap: 10 })
  pdf.text(`Cliente: ${report.clientName}`)
  pdf.text(`Unidade: ${report.plantName}`)
  pdf.text(`Técnico: ${report.technicianName}`)
  pdf.text(`Nº da OS: ${report.orderNumber}`)
  if (report.periodStart || report.periodEnd) {
    pdf.text(`Período: ${report.periodStart ?? '—'} a ${report.periodEnd ?? '—'}`)
  }
  if (report.activities.length > 0) {
    pdf.text(`Atividades: ${report.activities.join(', ')}`)
  }
  pdf.space(10)

  // ---- Equipamentos -------------------------------------------------------
  if (report.equipment.length > 0) {
    pdf.heading('Equipamentos')
    for (const item of report.equipment) pdf.text(item, { indent: 8 })
  }

  // ---- Diário: um bloco por dia ------------------------------------------
  pdf.heading('Diário de atividades')
  for (const day of report.journal) {
    pdf.ensure(LINE * 2)
    pdf.text(journalDayLabel(day.date), { bold: true, gap: 2 })
    for (const entry of day.entries) {
      pdf.text(`• ${entry.description} — ${REPORT_TIME_LABELS[entry.timeType]}`, { indent: 14 })
    }
    pdf.space(4)
  }

  // ---- Figuras (fotos) ----------------------------------------------------
  if (report.figures.length > 0) {
    pdf.heading('Registros fotográficos')
    report.figures.forEach((figure, index) => {
      pdf.figure(figure.caption, index + 1)
    })
  }

  // ---- Página final: considerações + aceite ------------------------------
  pdf.space(12)
  pdf.heading('Considerações do cliente')
  pdf.text(report.clientConsiderations?.trim() || '(sem considerações registradas)', { gap: 14 })
  pdf.text('Nome: ___________________________________', { gap: 4 })
  pdf.text('Cargo/Função: ______________________________', { gap: 4 })
  pdf.text('Assinatura: ________________________________', { gap: 4 })

  // O PDF usa WinAnsi (Latin-1): um byte por caractere. TextEncoder produziria
  // UTF-8 (2 bytes em acentos) e desalinharia xref e /Length.
  const text = pdf.build()
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff
  return bytes
}

/** Dispara o download do PDF no navegador (funciona offline). */
export function downloadServiceReportPdf(report: ServiceReportModel): void {
  const bytes = buildServiceReportPdf(report)
  const blob = new Blob([bytes as BlobPart], { type: 'application/pdf' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = `${report.number}.pdf`
  document.body.appendChild(link)
  link.click()
  link.remove()
  URL.revokeObjectURL(url)
}
