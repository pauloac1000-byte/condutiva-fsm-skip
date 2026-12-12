/**
 * Cliente da rota "Perguntar sobre os dados" do Assistente (Gestor, Líder e
 * Comercial). A validação de perfil é SEMPRE no servidor — aqui só chamamos
 * POST /backend/v1/condutiva/assistant/data-query (pb.send com 2 argumentos).
 */
import pb from '@/lib/pocketbase/client'
import { AssistantForbiddenError } from '@/services/assistantService'

const DATA_QUERY_ENDPOINT = '/backend/v1/condutiva/assistant/data-query'

interface DataQueryApiResponse {
  reply?: unknown
  osUsadas?: unknown
}

export interface DataQueryResult {
  reply: string
  /** Números das OS citadas na resposta (ex.: "OS-2025-001"). */
  osUsadas: string[]
}

/** Envia a pergunta de dados ao servidor e devolve a resposta + OS citadas. */
export async function askAssistantDataQuery(question: string): Promise<DataQueryResult> {
  try {
    const response = (await pb.send(DATA_QUERY_ENDPOINT, {
      method: 'POST',
      body: { question },
      requestKey: null,
    })) as DataQueryApiResponse | null
    const reply = typeof response?.reply === 'string' ? response.reply.trim() : ''
    if (!reply) {
      return {
        reply: 'O assistente não retornou texto. Tente reformular a pergunta.',
        osUsadas: [],
      }
    }
    const osUsadas = Array.isArray(response?.osUsadas)
      ? response.osUsadas.filter((numero): numero is string => typeof numero === 'string')
      : []
    return { reply, osUsadas }
  } catch (error) {
    if ((error as { status?: number } | null)?.status === 403) {
      throw new AssistantForbiddenError()
    }
    throw new Error('Assistente indisponível agora. Verifique a conexão e tente novamente.')
  }
}
