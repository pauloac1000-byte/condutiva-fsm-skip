/** Exportação CSV local — Blob + download no navegador, sem upload para lugar nenhum. */

export type CsvValue = string | number

/** Junta linhas já formatadas em CSV com ; e BOM (Excel pt-BR abre acentos certo). */
export function buildCsv(header: string[], rows: CsvValue[][]): string {
  const escape = (value: CsvValue): string => {
    const text = String(value)
    return /[";\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }
  const lines = [header, ...rows].map((row) => row.map(escape).join(';'))
  return `\uFEFF${lines.join('\r\n')}`
}

/** Gera o arquivo e dispara o download no navegador. */
export function downloadCsv(filename: string, csv: string): void {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}
