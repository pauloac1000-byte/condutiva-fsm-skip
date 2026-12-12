/**
 * Cliente do Assistente IA (agente nativo "assistente-os" no Skip Cloud).
 *
 * A chamada é sempre ao SERVIDOR (hook assistant_chat.pb.js em
 * /backend/v1/condutiva/assistant/chat): a chave de IA nunca chega ao
 * navegador, o servidor monta o contexto da OS (cliente, ativo, sintoma,
 * histórico) e valida se técnico/parceiro só conversam sobre as PRÓPRIAS OS.
 *
 * IMPORTANTE: a OS é identificada pelo id público (campo `numero`,
 * "OS-AAAA-0000") — no frontend é o mesmo valor de ServiceOrder.id.
 */
import pb from '@/lib/pocketbase/client'

const CHAT_ENDPOINT = '/backend/v1/condutiva/assistant/chat'

export interface AssistantHistoryItem {
  role: 'user' | 'assistant'
  content: string
}

/** 403 do servidor: técnico/parceiro tentando conversar sobre OS de outro. */
export class AssistantForbiddenError extends Error {
  constructor() {
    super('Você só pode conversar sobre as suas OS.')
    this.name = 'AssistantForbiddenError'
  }
}

interface ChatApiResponse {
  reply?: unknown
}

/** Envia uma mensagem ao assistente e devolve o texto da resposta. */
export async function askAssistant(
  orderId: string | null,
  message: string,
  history: AssistantHistoryItem[] = [],
): Promise<string> {
  try {
    const response = (await pb.send(CHAT_ENDPOINT, {
      method: 'POST',
      body: { orderId: orderId ?? '', message, history },
      requestKey: null,
    })) as ChatApiResponse | null
    const reply = typeof response?.reply === 'string' ? response.reply.trim() : ''
    if (!reply) return 'O assistente não retornou texto. Tente reformular a pergunta.'
    return reply
  } catch (error) {
    if ((error as { status?: number } | null)?.status === 403) {
      throw new AssistantForbiddenError()
    }
    throw new Error('Assistente indisponível agora. Verifique a conexão e tente novamente.')
  }
}

/* ------------------------------------------------------------------ */
/* Contexto da OS em tela (ponte OrderDetailDialog → widget fixo)      */
/* ------------------------------------------------------------------ */

export const ASSISTANT_ORDER_EVENT = 'condutiva:assistente-os'

/** Publica qual OS está aberta em tela (id público) — ou limpa com null. */
export function setAssistantOrderContext(orderId: string | null): void {
  window.dispatchEvent(new CustomEvent<string | null>(ASSISTANT_ORDER_EVENT, { detail: orderId }))
}

/** Lê o id público da OS publicada no evento (para uso em testes/consumidores). */
export function assistantOrderIdFromEvent(event: Event): string | null {
  const detail = (event as CustomEvent<string | null>).detail
  return typeof detail === 'string' && detail ? detail : null
}
