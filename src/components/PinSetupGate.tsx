import { useCallback, useEffect, useState } from 'react'

import { PinSetupDialog } from '@/components/PinSetupDialog'
import { useProfile } from '@/contexts/ProfileContext'
import { pinExistsFor } from '@/services/pinService'
import { isDeviceOffline } from '@/services/authService'
import pb from '@/lib/pocketbase/client'

/**
 * Oferta de criação de PIN no primeiro login com sinal — uma vez por aba de
 * sessão, com "agora não". Quando já existe PIN (ou o aparelho está sem sinal,
 * caso em que o login nem chegou até aqui), a oferta não aparece.
 * Separada do AppRoutes para não remontar as rotas quando o diálogo abre/fecha.
 */
export function PinSetupGate() {
  const { authenticated, loading } = useProfile()
  const [offer, setOffer] = useState(false)
  const [dismissedThisTab, setDismissedThisTab] = useState(false)

  useEffect(() => {
    if (loading || !authenticated) return
    if (isDeviceOffline() || hasPinForCurrentUser() || dismissedThisTab) return
    setOffer(true)
  }, [authenticated, loading, dismissedThisTab])

  const dismiss = useCallback(() => {
    setOffer(false)
    setDismissedThisTab(true)
  }, [])

  if (loading || !authenticated) return null
  if (!offer || hasPinForCurrentUser() || isDeviceOffline()) return null

  return <PinSetupDialog offer={offer} onDismiss={dismiss} />
}

/** O usuário autenticado já tem PIN próprio no aparelho (PIN é por usuário). */
function hasPinForCurrentUser(): boolean {
  const userId = pb.authStore.record?.id
  return typeof userId === 'string' ? pinExistsFor(userId) : false
}
