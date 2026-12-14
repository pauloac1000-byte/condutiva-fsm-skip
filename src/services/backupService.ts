/**
 * Serviço de cópia de segurança (só Gestor).
 *
 * - Status:   GET /backend/v1/condutiva/backup/status (sem body em GET — a
 *             armadilha da v0.0.169: fetch recusa corpo em GET).
 * - Exportar: POST /backend/v1/condutiva/backup/exportar — resposta JSON com
 *             o .zip em base64; o LOG fica na coleção exportacoes_backup.
 * - Ambas resolvem o papel NO SERVIDOR (user_profiles.user = auth.id).
 */
import pb from '@/lib/pocketbase/client'
import { toRemoteError } from '@/services/remoteStore'

const STATUS_ENDPOINT = '/backend/v1/condutiva/backup/status'
const EXPORT_ENDPOINT = '/backend/v1/condutiva/backup/exportar'

export interface BackupStatus {
  /** ISO da última exportação ou null quando nunca exportou. */
  ultimaExportacao: string | null
  exportadoPorNome: string
  exportadoPorEmail: string
  totalColecoes: number
}

export interface BackupExportResult {
  nomeArquivo: string
  totalColecoes: number
  colecoes: string[]
  /** ISO de quando o servidor gerou o arquivo. */
  geradoEm: string
}

interface ApiStatus {
  ultimaExportacao?: unknown
  exportadoPorNome?: unknown
  exportadoPorEmail?: unknown
  totalColecoes?: unknown
  error?: unknown
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function mapStatus(raw: ApiStatus | null | undefined): BackupStatus {
  const data = raw ?? {}
  return {
    ultimaExportacao: typeof data.ultimaExportacao === 'string' ? data.ultimaExportacao : null,
    exportadoPorNome: str(data.exportadoPorNome),
    exportadoPorEmail: str(data.exportadoPorEmail),
    totalColecoes: Number.isFinite(Number(data.totalColecoes)) ? Number(data.totalColecoes) : 0,
  }
}

/** Mensagem curta de erro de API (status/response), com fallback. */
function mensagemErro(error: unknown, fallback: string): string {
  const candidate = error as {
    status?: number
    response?: { message?: string; error?: string }
    message?: string
  }
  return (
    candidate?.response?.message ||
    candidate?.response?.error ||
    (typeof candidate?.message === 'string' && candidate.message ? candidate.message : '') ||
    fallback
  )
}

export const backupService = {
  /** Última exportação: data/hora, quem e quantas coleções. */
  async status(): Promise<BackupStatus> {
    try {
      const raw = (await pb.send(STATUS_ENDPOINT, { requestKey: null })) as ApiStatus | null
      return mapStatus(raw)
    } catch (error) {
      const status = (error as { status?: number } | null)?.status
      if (status === 403) throw new Error('Apenas o Gestor pode ver o backup.')
      if (status === 401) throw new Error('Sessão expirada. Entre novamente.')
      throw toRemoteError(error, 'Falha ao consultar o status do backup.')
    }
  },

  /**
   * Exporta tudo: o servidor gera um CSV por coleção (; + BOM UTF-8, \r\n),
   * monta o .zip e devolve em base64; aqui ele vira Blob baixável.
   * Campos sensíveis (senhas, tokens, segredos) são filtrados no servidor.
   */
  async exportarTudo(): Promise<BackupExportResult> {
    let raw: {
      ok?: unknown
      nomeArquivo?: unknown
      geradoEm?: unknown
      totalColecoes?: unknown
      colecoes?: unknown
      zipBase64?: unknown
    } | null
    try {
      raw = (await pb.send(EXPORT_ENDPOINT, {
        method: 'POST',
        body: {},
        requestKey: null,
      })) as typeof raw
    } catch (error) {
      const status = (error as { status?: number } | null)?.status
      if (status === 403) throw new Error('Apenas o Gestor pode exportar o backup.')
      if (status === 401) throw new Error('Sessão expirada. Entre novamente.')
      throw toRemoteError(error, 'Falha ao gerar o backup.')
    }

    if (!raw || raw.ok !== true || typeof raw.zipBase64 !== 'string' || !raw.zipBase64) {
      throw new Error('O servidor não devolveu o arquivo do backup.')
    }

    const base64 = raw.zipBase64
    const binario = atob(base64)
    const bytes = new Uint8Array(binario.length)
    for (let i = 0; i < binario.length; i++) bytes[i] = binario.charCodeAt(i)
    const blob = new Blob([bytes], { type: 'application/zip' })

    const nomeArquivo = str(raw.nomeArquivo) || 'condutiva-backup.zip'
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = nomeArquivo
    document.body.appendChild(link)
    link.click()
    link.remove()
    // Dá um ciclo ao navegador para iniciar o download antes de revogar.
    setTimeout(() => URL.revokeObjectURL(url), 10_000)

    return {
      nomeArquivo,
      totalColecoes: Number.isFinite(Number(raw.totalColecoes)) ? Number(raw.totalColecoes) : 0,
      colecoes: Array.isArray(raw.colecoes) ? raw.colecoes.map((c) => str(c)).filter(Boolean) : [],
      geradoEm: str(raw.geradoEm) || new Date().toISOString(),
    }
  },
}
