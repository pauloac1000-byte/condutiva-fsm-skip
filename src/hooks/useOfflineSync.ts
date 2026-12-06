import { useCallback, useEffect, useRef, useState } from 'react'

import { useToast } from '@/hooks/use-toast'
import { offlineService, type SyncQueueItem } from '@/services/offlineService'

/** Frequência de atualização do contador de pendentes no cabeçalho. */
const COUNT_POLL_MS = 5_000
/** Intervalo da sincronização automática (quando há pendentes e há sinal). */
const AUTO_SYNC_MS = 60_000

/**
 * Estado de conexão + fila de sincronização offline para a interface.
 * Gatilhos implementados aqui: evento "online" do navegador, intervalo
 * automático de 60s quando há pendentes e chamada manual (syncNow).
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
        const result = await offlineService.syncAll()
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
      void syncNow()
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

  // Gatilho 2: sincronização automática a cada 60s quando há pendentes.
  useEffect(() => {
    if (!online || pendingCount === 0) return
    const timer = setInterval(() => void syncNow({ silent: true }), AUTO_SYNC_MS)
    return () => clearInterval(timer)
  }, [online, pendingCount, syncNow])

  return { online, pendingCount, pendingItems, syncing, syncNow, refreshCount }
}
