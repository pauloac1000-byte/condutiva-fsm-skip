/**
 * Extração de texto de PDF no navegador, sem dependência nova.
 *
 * Estratégia: localiza os fluxos "stream ... endstream" do arquivo, tenta
 * descomprimir com DecompressionStream("deflate") (zlib, suportado nos
 * navegadores atuais) e extrai as strings dos operadores de texto do PDF
 * (blocos BT ... ET). PDFs digitalizados (imagem, sem camada de texto)
 * retornam pouco ou nada: a tela avisa para colar o texto manualmente.
 */

export interface PdfExtraction {
  text: string
  /** Quantidade de caracteres úteis extraídos. */
  charCount: number
  /** true quando o PDF parece digitalizado (sem camada de texto). */
  scanned: boolean
}

/** Limite abaixo do qual consideramos o PDF sem texto útil. */
const MIN_USEFUL_CHARS = 30

function latin1(bytes: Uint8Array): string {
  let out = ''
  const chunk = 0x8000
  for (let i = 0; i < bytes.length; i += chunk) {
    out += String.fromCharCode(...bytes.subarray(i, i + chunk))
  }
  return out
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array | null> {
  if (typeof DecompressionStream === 'undefined') return null
  try {
    const stream = new Blob([bytes as BlobPart])
      .stream()
      .pipeThrough(new DecompressionStream('deflate'))
    const buffer = await new Response(stream).arrayBuffer()
    return new Uint8Array(buffer)
  } catch {
    return null
  }
}

/** Desfaz escapes de strings do PDF: \( \) \\ \n e octal \ddd. */
function unescapePdfString(raw: string): string {
  return raw.replace(/\\(n|r|t|b|f|\(|\)|\\|[0-7]{1,3})/g, (_all, esc: string) => {
    switch (esc) {
      case 'n':
      case 'r':
        return '\n'
      case 't':
        return '\t'
      case 'b':
      case 'f':
        return ''
      case '(':
      case ')':
      case '\\':
        return esc
      default: {
        const code = parseInt(esc, 8)
        return Number.isFinite(code) && code > 31 ? String.fromCharCode(code) : ''
      }
    }
  })
}

/**
 * Extrai o texto de um conteúdo PDF já descomprimido: junta as strings
 * entre parênteses dos operadores de texto e quebra linha nos saltos
 * de linha do PDF (Td, TD, T* e fim de bloco de texto).
 */
function textFromContent(content: string): string {
  const withBreaks = content.replace(/(\bT[ddD*]\b|\bET\b|\bTD\b|')/g, '\n$1\n')
  const parts: string[] = []
  const stringPattern = /\(((?:[^()\\]|\\.)*)\)/g
  let match: RegExpExecArray | null
  while ((match = stringPattern.exec(withBreaks)) !== null) {
    parts.push(unescapePdfString(match[1]))
  }
  return parts
    .join(' ')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ?\n ?/g, '\n')
    .trim()
}

/** Localiza e descomprime os fluxos de conteúdo do PDF. */
async function extractStreams(bytes: Uint8Array): Promise<string[]> {
  const raw = latin1(bytes)
  const streams: string[] = []
  const marker = /stream\r?\n/g
  let match: RegExpExecArray | null
  while ((match = marker.exec(raw)) !== null) {
    const start = match.index + match[0].length
    const end = raw.indexOf('endstream', start)
    if (end < 0) break
    marker.lastIndex = end
    const slice = bytes.subarray(start, end)
    const before = raw.slice(Math.max(0, match.index - 400), match.index)
    let text: string | null = null
    if (/FlateDecode/.test(before)) {
      const inflated = await inflate(slice)
      if (inflated) text = latin1(inflated)
    }
    if (text === null) text = raw.slice(start, end)
    streams.push(text)
  }
  return streams
}

/**
 * Extrai o texto de um arquivo PDF enviado pelo usuário. Nunca lança:
 * falha de leitura vira PDF "digitalizado" (sem texto) para a tela avisar.
 */
export async function extractPdfText(file: File): Promise<PdfExtraction> {
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    if (bytes.length === 0 || String.fromCharCode(...bytes.subarray(0, 5)) !== '%PDF-') {
      return { text: '', charCount: 0, scanned: true }
    }
    const streams = await extractStreams(bytes)
    const chunks: string[] = []
    for (const stream of streams) {
      const text = textFromContent(stream)
      if (text) chunks.push(text)
    }
    const full = chunks.join('\n').trim()
    return { text: full, charCount: full.length, scanned: full.length < MIN_USEFUL_CHARS }
  } catch {
    return { text: '', charCount: 0, scanned: true }
  }
}
