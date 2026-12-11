import PocketBase from 'pocketbase'

const pb = new PocketBase(import.meta.env.VITE_POCKETBASE_URL)
pb.autoCancellation(false)

/**
 * Estado de conectividade com o banco, derivado do resultado da ÚLTIMA
 * consulta HTTP feita pelo client do PocketBase (ponto único: o fetch é
 * embrulhado no beforeSend, então cobre TODAS as chamadas de TODOS os
 * serviços — sucesso, erro HTTP e falha de rede sem resposta).
 *
 * - "ok"    → o banco respondeu (status < 500; 4xx é erro de dados/sessão,
 *             não de conexão).
 * - "down"  → a última consulta não conseguiu falar com o banco (sem sinal,
 *             timeout, DNS ou erro 5xx do servidor).
 * - "unknown" → nenhuma consulta feita ainda nesta sessão.
 *
 * O selo do cabeçalho escuta o evento 'condutiva:db-status' para refletir o
 * resultado da consulta mais recente.
 */
export type DbStatus = 'unknown' | 'ok' | 'down'

let lastDbStatus: DbStatus = 'unknown'

function markDbStatus(status: DbStatus) {
  if (lastDbStatus === status) return
  lastDbStatus = status
  window.dispatchEvent(new CustomEvent<DbStatus>('condutiva:db-status', { detail: status }))
}

/** Estado atual, sem esperar um evento. */
export function currentDbStatus(): DbStatus {
  return lastDbStatus
}

pb.beforeSend = function (url, options) {
  const originalFetch = options.fetch ?? fetch.bind(window)
  options.fetch = async (...args) => {
    try {
      const response = await originalFetch(...args)
      markDbStatus(response.status >= 500 ? 'down' : 'ok')
      return response
    } catch (error) {
      // Sem resposta do servidor (rede caída, timeout ou cancelamento
      // externo): marca como sem conexão e repassa o erro original.
      markDbStatus('down')
      throw error
    }
  }
  return { url, options }
}

export default pb
