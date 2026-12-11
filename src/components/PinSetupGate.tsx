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
 *
 * A oferta só sai ~10s depois de a sessão ficar estável (autenticada e com
 * carregamento concluído): nada de diálogo aparecendo no instante do login,
 * enquanto o app ainda está montando a primeira tela.
 */
const PIN_OFFER_DELAY_MS = 10_000

export function PinSetupGate() {
  const { authenticated, loading } = useProfile()
  const [stable, setStable] = useState(false)
  const [offer, setOffer] = useState(false)
  const [dismissedThisTab, setDismissedThisTab] = useState(false)

  // Marca "sessão estável" só após 10s contínuos autenticado (sem loading).
  useEffect(() => {
    if (loading || !authenticated) {
      setStable(false)
      return
    }
    const timer = window.setTimeout(() => setStable(true), PIN_OFFER_DELAY_MS)
    return () => window.clearTimeout(timer)
  }, [authenticated, loading])

  useEffect(() => {
    if (!stable || dismissedThisTab) return
    if (isDeviceOffline() || hasPinForCurrentUser()) return
    setOffer(true)
  }, [stable, dismissedThisTab])

  const dismiss = useCallback(() => {
    setOffer(false)
    setDismissedThisTab(true)
  }, [])

  if (loading || !authenticated) return null
  if (!offer || !stable || hasPinForCurrentUser() || isDeviceOffline()) return null

  return <PinSetupDialog offer={offer} onDismiss={dismiss} />
}

/** O usuário autenticado já tem PIN próprio no aparelho (PIN é por usuário). */
function hasPinForCurrentUser(): boolean {
  const userId = pb.authStore.record?.id
  return typeof userId === 'string' ? pinExistsFor(userId) : false
}
