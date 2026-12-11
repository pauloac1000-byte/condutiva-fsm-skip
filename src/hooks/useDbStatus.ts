import { useEffect, useState } from 'react'

import { currentDbStatus, type DbStatus } from '@/lib/pocketbase/client'

/**
 * Estado da última consulta ao banco (PocketBase), atualizado num ponto único
 * (client do PocketBase) e espelhado em quem consulta este hook — hoje o selo
 * "Banco conectado / Sem conexão com o banco" do menu lateral.
 */
export function useDbStatus(): DbStatus {
  const [status, setStatus] = useState<DbStatus>(currentDbStatus())

  useEffect(() => {
    function onStatus(event: Event) {
      setStatus((event as CustomEvent<DbStatus>).detail)
    }
    window.addEventListener('condutiva:db-status', onStatus)
    return () => window.removeEventListener('condutiva:db-status', onStatus)
  }, [])

  return status
}
