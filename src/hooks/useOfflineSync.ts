import { useCallback, useEffect, useRef, useState } from 'react'

import { useToast } from '@/hooks/use-toast'
import { offlineService, type SyncQueueItem } from '@/services/offlineService'

/** Frequência de atualização do contador de pendentes no cabeçalho. */
const COUNT_POLL_MS = 5_000
/** Varredura automática da fila quando há pendentes e há sinal. */
const AUTO_SYNC_MS = 30_000
/** Backoff após um ciclo com falha de envio: 15s, 30s, 60s (teto). */
const RETRY_BACKOFF_MS = [15_000, 30_000, 60_000]

/**
 * Estado de conexão + fila de sincronização offline para a interface.
 *
 * O envio usa offlineService.syncOrdered — percorre a fila em ordem de
 * criação (check-in, checklist, medições, fotos, relatório, laudos e aceite
 * da mesma OS nessa ordem), com nova tentativa automática em backoff por
 * item: quem falha permanece na fila e o ciclo seguinte reenvia, sem perder
 * nem duplicar (idempotência no sync_log do Skip Cloud).
 *
 * Gatilhos: evento "online" do navegador, varredura automática de 30s
 * quando há pendentes, backoff após falha e chamada manual (syncNow).
 * O gatilho "pós-save" fica no painel de execução offline, que chama
 * offlineService.syncAll() logo depois de gravar no aparelho.
 */
export function useOfflineSync() {
  const { toast } = useToast()
  const [online, setOnline] = useState(() =>
    typeof navigator === 'undefined' ? true : navigator.onLine,
  )
  const [pendingCount, setPendingCount] = useState(0)
  const [pendingItems, setPendingItems] = useState<SyncQueueItem[]>([])
  const [syncing, setSyncing] = useState(false)
  const syncingRef = useRef(false)
  const backoffRef = useRef(0)

  const refreshCount = useCallback(async () => {
    try {
      const items = await offlineService.listPending()
      setPendingItems(items)
      setPendingCount(items.length)
    } catch {
      // Sem armazenamento offline: contador simplesmente fica em zero.
    }
  }, [])

  const syncNow = useCallback(
    async (options?: { silent?: boolean }) => {
      if (syncingRef.current) return { synced: 0, conflicts: 0 }
      syncingRef.current = true
      setSyncing(true)
      try {
        // Contagem ao vivo: atualiza a cada item enviado da fila.
        const result = await offlineService.syncOrdered((pending) => setPendingCount(pending))
        if (result.synced > 0 && !options?.silent) {
          toast({
            title: `${result.synced} registro${result.synced === 1 ? '' : 's'} sincronizado${result.synced === 1 ? '' : 's'}.`,
            description:
              result.conflicts > 0
                ? `${result.conflicts} conflito${result.conflicts === 1 ? '' : 's'}: a versão do técnico prevaleceu — Gestor e Líder foram avisados.`
                : undefined,
          })
        }
        return result
      } catch {
        return { synced: 0, conflicts: 0 }
      } finally {
        syncingRef.current = false
        setSyncing(false)
        void refreshCount()
      }
    },
    [toast, refreshCount],
  )

  // Gatilho 1: voltou o sinal → sincroniza imediatamente.
  useEffect(() => {
    const handleOnline = () => {
      setOnline(true)
      backoffRef.current = 0
      void syncNow({ silent: true })
    }
    const handleOffline = () => setOnline(false)
    window.addEventListener('online', handleOnline)
    window.addEventListener('offline', handleOffline)
    return () => {
      window.removeEventListener('online', handleOnline)
      window.removeEventListener('offline', handleOffline)
    }
  }, [syncNow])

  // Contador de pendentes: carga inicial + atualização periódica.
  useEffect(() => {
    void refreshCount()
    const timer = setInterval(() => void refreshCount(), COUNT_POLL_MS)
    return () => clearInterval(timer)
  }, [refreshCount])

  // Gatilhos 2 e 3: varredura automática quando há pendentes; após um ciclo
  // com falha, nova tentativa em backoff (15s → 30s → 60s).
  useEffect(() => {
    if (!online || pendingCount === 0) return
    const delay =
      backoffRef.current > 0 ? RETRY_BACKOFF_MS[Math.min(backoffRef.current - 1, 2)] : AUTO_SYNC_MS
    const timer = setTimeout(() => {
      void syncNow({ silent: true }).then((result) => {
        const hadFailure = result.synced === 0 && syncingRef.current === false
        backoffRef.current = hadFailure ? Math.min(backoffRef.current + 1, 3) : 0
      })
    }, delay)
    return () => clearTimeout(timer)
  }, [online, pendingCount, syncing, syncNow])

  return { online, pendingCount, pendingItems, syncing, syncNow, refreshCount }
}
