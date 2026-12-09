/**
 * Loop de sincronização da fila offline: roda continuamente enquanto o app do
 * técnico estiver aberto e envia os itens pendentes ao Skip Cloud quando há
 * sinal — ao abrir o app, ao voltar a conexão e a cada varredura periódica.
 *
 * - Nova tentativa automática com BACKOFF por item que falha (a fila nunca
 *   perde um item: ele permanece e é reenviado no próximo ciclo).
 * - Contagem ao vivo da fila para o indicador do cabeçalho ("Tudo enviado" /
 *   "N itens pendentes") — atualiza a cada item enviado.
 *
 * Substitui as chamadas pontuais de offlineService.syncAll feitas antes pelo
 * AppHeader (sem mudar nenhuma tela do técnico).
 */

import { useCallback, useEffect, useRef, useState } from 'react'

import { toast } from '@/hooks/use-toast'
import { offlineService } from '@/services/offlineService'

const SCAN_INTERVAL_MS = 45_000
/** Backoff entre ciclos após falha de envio: 5s, 10s, 20s, 40s (teto). */
const BACKOFF_MS = [5_000, 10_000, 20_000, 40_000]

export interface OfflineSyncState {
  /** Itens ainda na fila (pendentes de envio). */
  pending: number
  /** O loop está enviando itens agora? */
  syncing: boolean
  /** Itens enviados nesta sessão. */
  sentThisSession: number
}

export function useOfflineSyncLoop() {
  const [state, setState] = useState<OfflineSyncState>({
    pending: 0,
    syncing: false,
    sentThisSession: 0,
  })
  const backoffIndex = useRef(0)
  const running = useRef(false)
  const timer = useRef<number | null>(null)
  const sentRef = useRef(0)

  const schedule = useCallback((delayMs: number) => {
    if (timer.current !== null) window.clearTimeout(timer.current)
    timer.current = window.setTimeout(run, delayMs)
  }, [])

  const run = useCallback(async () => {
    if (running.current || !offlineService.isOnline() || !offlineService.isSupported()) {
      schedule(SCAN_INTERVAL_MS)
      return
    }
    running.current = true
    setState((previous) => ({ ...previous, syncing: true }))
    let failed = false
    try {
      const result = await offlineService.syncOrdered((pendingCount) => {
        setState((previous) => ({ ...previous, pending: pendingCount }))
      })
      if (result.synced > 0) {
        sentRef.current += result.synced
        setState((previous) => ({ ...previous, sentThisSession: sentRef.current }))
        toast({
          title: 'Sincronização concluída',
          description:
            result.synced === 1
              ? '1 registro enviado ao Skip Cloud.'
              : `${result.synced} registros enviados ao Skip Cloud.`,
        })
      }
      const pending = await offlineService.pendingCount()
      setState((previous) => ({ ...previous, pending }))
      backoffIndex.current = 0 // ciclo sem falha zera o backoff
    } catch {
      failed = true
    } finally {
      running.current = false
      setState((previous) => ({ ...previous, syncing: false }))
      const delay = failed
        ? BACKOFF_MS[Math.min(backoffIndex.current++, BACKOFF_MS.length - 1)]
        : SCAN_INTERVAL_MS
      schedule(delay)
    }
  }, [schedule])

  useEffect(() => {
    // Contagem inicial da fila (mesmo offline, o indicador mostra o pendente).
    offlineService
      .pendingCount()
      .then((pending) => setState((previous) => ({ ...previous, pending })))
      .catch(() => undefined)

    run()
    // Volta o sinal → sincroniza imediatamente (sem esperar o próximo ciclo).
    window.addEventListener('online', run)
    return () => {
      window.removeEventListener('online', run)
      if (timer.current !== null) window.clearTimeout(timer.current)
    }
  }, [run])

  return state
}
