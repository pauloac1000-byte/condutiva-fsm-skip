/**
 * Importação de dados — extração de campos de um PDF de OS Condutiva.
 *
 * NADA aqui grava no banco: o PDF é lido no navegador (sem enviar nada a
 * servidor externo) e o resultado é só para exibição/edição na tela.
 * A importação efetiva dos dados é uma rodada futura.
 */

import { extractPdfText } from '@/services/pdfTextExtractor'
import { extractOrderNumber } from '@/services/orderImportParser'

/** Campos extraídos do PDF de uma OS (só exibição — nada é gravado). */
export interface OsExtraida {
  /** Número da OS extraído do PDF, no formato "OS xxxx" (ex.: "OS 3060"). */
  numero: string
  /** Razão social (campo "Nome:" do bloco de identificação). */
  nome: string
  /** Nome de fantasia (campo "Fantasia:"). */
  fantasia: string
  /** Endereço do cliente (campo "Endereço:" dentro do bloco do cliente). */
  endereco: string
  /** Cidade e UF ("Sorriso / MT"). */
  cidadeUf: string
  /** CEP do cliente. */
  cep: string
  /** Telefone do cliente. */
  telefone: string
  /** E-mail de contato do cliente, quando houver. */
  email: string
  /** Técnico responsável pela OS. */
  tecnico: string
  /** Data de abertura da OS (dd/mm/aaaa). */
  dataAbertura: string
  /** Previsão de entrega (dd/mm/aaaa). */
  previsaoEntrega: string
  /** Escopo do serviço (bloco "Serviço a ser executado:"). */
  escopo: string
  /** Tipo de OS sugerido, a partir do título/subtítulo do relatório. */
  tipoOsSugerido: string
}

const TIPOS_OS = [
  'Instalação',
  'Manutenção Corretiva',
  'Manutenção Preventiva',
  'Calibração',
  'Comissionamento',
  'Laudo Técnico',
] as const

/** Sugere o tipo da OS a partir do subtítulo do relatório (ex.: "INSTALAÇÃO"). */
function sugerirTipoOs(texto: string): string {
  const linhaTitulo = texto.split('\n').find((l) => /PRESTAÇÃO DE SERV/i.test(l))
  if (linhaTitulo) {
    const m = linhaTitulo.match(/PRESTAÇÃO DE SERV\.?\s*[-–]?\s*(.+)/i)
    if (m) {
      const bruto = m[1].trim()
      const achado = TIPOS_OS.find((t) => bruto.toUpperCase().includes(t.toUpperCase()))
      if (achado) return achado
      return bruto.charAt(0).toUpperCase() + bruto.slice(1).toLowerCase()
    }
  }
  return ''
}

/** Normaliza "30/11/2026" (mantém); aceita também "2026-11-30". */
function normalizarData(valor: string): string {
  const v = valor.trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(v)) return v
  return v
}

/**
 * Recorta o valor depois de um rótulo tipo "Fantasia:", na mesma linha,
 * parando no próximo rótulo conhecido do relatório.
 */
function valorAposRotulo(linha: string, rotulo: string): string {
  const idx = linha.indexOf(rotulo)
  if (idx < 0) return ''
  const depois = linha.slice(idx + rotulo.length)
  // Para no próximo rótulo conhecido (linha é um mapa de campos no PDF).
  const proximoRotulo =
    /(?:Fantasia|Nome|Endereço|Cidade\/UF|CEP|Telefone|E-mail|Contato|Técnico Responsável|Data abertura|Previsão Entrega|Garantia|Condição de Pagamento|Bairro|RG\/IE|CPF\/CNPJ|IM|Solicitante)/i
  const m = depois.match(proximoRotulo)
  const bruto = (m && m.index !== undefined ? depois.slice(0, m.index) : depois).trim()
  return bruto.replace(/^[:\s]+/, '').trim()
}

/** Procura a ÚLTIMA linha que contenha o rótulo: no relatório o bloco do
 * cliente vem depois do cabeçalho da Condutiva, que repete rótulos
 * (Endereço, CEP, Telefone) — o dado do cliente é a última ocorrência. */
function linhaCom(texto: string[], rotulo: string): string {
  const alvo = rotulo.toLowerCase()
  for (let i = texto.length - 1; i >= 0; i--) {
    if (texto[i].toLowerCase().includes(alvo)) return texto[i]
  }
  return ''
}

/** Extrai os campos do cliente/OS do texto do PDF. Nunca lança. */
export function extrairCamposOs(texto: string): OsExtraida {
  const linhas = texto
    .split('\n')
    .map((l) => l.replace(/\s+/g, ' ').trim())
    .filter(Boolean)

  const fantasia = valorAposRotulo(linhaCom(linhas, 'Fantasia'), 'Fantasia:')
  const nome = valorAposRotulo(linhaCom(linhas, 'Nome:'), 'Nome:')
  // Bloco do cliente: fica ENTRE "Solicitante:" e "Condição de Pagamento".
  const idxSolicitante = linhas.findIndex((l) => /Solicitante/i.test(l))
  const idxCondPag = linhas.findIndex((l) => /Condição de Pagamento/i.test(l))
  const blocoCliente =
    idxSolicitante >= 0 && idxCondPag > idxSolicitante
      ? linhas.slice(idxSolicitante, idxCondPag + 1)
      : linhas
  const endereco = valorAposRotulo(linhaCom(blocoCliente, 'Endereço:'), 'Endereço:')
  const cidadeUf = valorAposRotulo(linhaCom(blocoCliente, 'Cidade/UF'), 'Cidade/UF:')
  const cep = valorAposRotulo(linhaCom(blocoCliente, 'CEP:'), 'CEP:')
  const tecnico = valorAposRotulo(linhaCom(linhas, 'Técnico Responsável'), 'Técnico Responsável:')
  const dataAbertura = normalizarData(
    valorAposRotulo(linhaCom(linhas, 'Data abertura'), 'Data abertura:'),
  )
  const previsaoEntrega = normalizarData(
    valorAposRotulo(linhaCom(linhas, 'Previsão Entrega'), 'Previsão Entrega:'),
  )

  // Telefone: no bloco do cliente o rótulo aparece como
  // "Contato E-mail:Telefone: (66) 3544-0662" — pega o da linha do cliente
  // (o telefone da Condutiva está no cabeçalho, fora do bloco).
  let telefone = ''
  for (let i = blocoCliente.length - 1; i >= 0; i--) {
    if (/Telefone:/i.test(blocoCliente[i])) {
      // No PDF anexo o rótulo vem colado antes do número.
      const m = blocoCliente[i].match(/\(\d{2}\)\s?\d{4,5}-?\d{4}/)
      if (m) {
        telefone = m[0]
        break
      }
    }
  }

  // E-mail de contato do cliente: no PDF anexo o campo vem VAZIO
  // ("Contato E-mail:Telefone: …" é o telefone do cliente, não e-mail),
  // então só aceitamos um e-mail que NÃO seja o da Condutiva.
  let email = ''
  const mEmail = texto.match(/[\w.+-]+@[\w-]+\.[\w.]+/)
  if (mEmail && !/condutiva\.com\.br$/i.test(mEmail[0])) {
    email = mEmail[0]
  }

  // Escopo do serviço: bloco "Serviço a ser executado:" até o rodapé
  // (a linha final repete o nome do solicitante + o carimbo de data/hora).
  const idxEscopo = linhas.findIndex((l) => /Serviço a ser executado/i.test(l))
  let escopo = ''
  if (idxEscopo >= 0) {
    let fim = linhas.length
    for (let i = linhas.length - 1; i > idxEscopo; i--) {
      // Rodapé: data/hora do carimbo ("\d{2}/\d{2}/\d{4} - \d{2}:\d{2}")
      if (/\d{2}\/\d{2}\/\d{4} - \d{2}:\d{2}/.test(linhas[i])) {
        fim = i
        break
      }
    }
    escopo = linhas
      .slice(idxEscopo + 1, fim)
      .join('\n')
      .trim()
    // Remove da última linha do escopo um nome solto repetido do rodapé.
    escopo = escopo.replace(/\n\d{2}\/\d{2}\/\d{4}.*$/s, '').trim()
  }

  return {
    numero: extractOrderNumber(texto) ?? '',
    nome,
    fantasia,
    endereco,
    cidadeUf,
    cep,
    telefone,
    email,
    tecnico,
    dataAbertura,
    previsaoEntrega,
    escopo,
    tipoOsSugerido: sugerirTipoOs(texto),
  }
}

/** Lê o arquivo PDF, extrai o texto e mapeia os campos da OS. Nunca lança. */
export async function extrairOsDePdf(
  file: File,
): Promise<{ extraida: OsExtraida | null; erro?: string }> {
  const { text, scanned, charCount } = await extractPdfText(file)
  if (scanned || charCount < 30) {
    return {
      extraida: null,
      erro: 'Não foi possível ler o texto deste PDF (parece digitalizado ou vazio). Tente um PDF com camada de texto.',
    }
  }
  const extraida = extrairCamposOs(text)
  if (!extraida.nome && !extraida.fantasia && !extraida.endereco && !extraida.escopo) {
    return {
      extraida: null,
      erro: 'O PDF não parece ser uma OS Condutiva — nenhum campo conhecido foi encontrado.',
    }
  }
  return { extraida }
}
