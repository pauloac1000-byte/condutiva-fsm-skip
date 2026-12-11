/**
 * IA de diagnóstico: chama a Groq PELO SERVIDOR (hooks em /backend/v1/),
 * nunca com a chave no navegador. Toda falha (rede, timeout, sem chave,
 * erro HTTP) vira o erro "IA indisponível" mostrado na tela — e nada
 * grava aqui: o que a IA devolve é só sugestão para o técnico revisar.
 */
import pb from '@/lib/pocketbase/client'

/** Uma causa provável sugerida pela IA. */
export interface LikelyCause {
  titulo: string
  motivo: string
}

/** Erro padronizado: a tela mostra a mensagem e o resto segue funcionando. */
export class AiUnavailableError extends Error {
  constructor() {
    super('IA indisponível')
    this.name = 'AiUnavailableError'
  }
}

function unwrap(error: unknown): AiUnavailableError {
  // PocketBase devolve { url, status, response: { message? } } no ClientResponseError.
  const candidate = error as { status?: number; response?: { message?: string; error?: string } }
  const message = candidate?.response?.message || candidate?.response?.error || ''
  const err = new AiUnavailableError()
  if (message && message !== 'IA indisponível') {
    err.message = message
  }
  return err
}

interface CausasResponse {
  causes?: { titulo?: string; motivo?: string }[]
}
interface CausaRaizResponse {
  text?: string
}

/**
 * 3 causas mais prováveis para o sintoma descrito na OS.
 * O servidor monta o contexto (histórico do ativo + até 5 OS parecidas,
 * sem valores/custos) e consulta a Groq.
 */
export async function fetchLikelyCauses(orderId: string, sintoma: string): Promise<LikelyCause[]> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/ai/causas-provaveis', {
      method: 'POST',
      body: { orderId, sintoma },
    })) as CausasResponse
    const causes = (res.causes ?? [])
      .map((c) => ({
        titulo: String(c?.titulo ?? '').trim(),
        motivo: String(c?.motivo ?? '').trim(),
      }))
      .filter((c) => c.titulo)
    if (causes.length === 0) throw new AiUnavailableError()
    return causes
  } catch (error) {
    throw unwrap(error)
  }
}

/**
 * Texto de "causa raiz e solução" gerado a partir das anotações do técnico.
 * Só um rascunho para ele revisar — gravação é decisão dele na tela da OS.
 */
export async function fetchRootCauseText(orderId: string, anotacoes: string): Promise<string> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/ai/causa-raiz', {
      method: 'POST',
      body: { orderId, anotacoes },
    })) as CausaRaizResponse
    const text = String(res.text ?? '').trim()
    if (!text) throw new AiUnavailableError()
    return text
  } catch (error) {
    throw unwrap(error)
  }
}
