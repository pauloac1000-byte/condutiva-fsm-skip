import { useCallback, useEffect, useState } from 'react'

import { Download, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { useProfile } from '@/contexts/ProfileContext'

/**
 * Aviso "Instalar no celular": barra discreta na parte de baixo com o botão
 * de instalar e o de dispensar. Aparece uma única vez — ao dispensar, a
 * chave `condutiva-fsm-install-dismissed` é gravada e o aviso não volta,
 * nem recarregando (uma única vez por dispositivo, via localStorage).
 *
 * Aparece somente para os papéis Técnico e Parceiro Externo (o perfil do
 * ProfileContext) e somente quando a página está num celular (largura ou
 * user agent mobile). Sem biblioteca nova: detecção simples.
 */
const DISMISS_KEY = 'condutiva-fsm-install-dismissed'

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>
}

function isMobileDevice(): boolean {
  const byUserAgent = /android|iphone|ipad|ipod|opera mini|iemobile|mobile/i.test(
    navigator.userAgent,
  )
  const byViewport = window.matchMedia('(max-width: 640px)').matches
  return byUserAgent || byViewport
}

function alreadyInstalled(): boolean {
  const standaloneByMedia = window.matchMedia('(display-mode: standalone)').matches
  const standaloneByIos =
    'standalone' in navigator && (navigator as { standalone?: boolean }).standalone === true
  return standaloneByMedia || standaloneByIos
}

function wasDismissed(): boolean {
  try {
    return window.localStorage.getItem(DISMISS_KEY) === 'true'
  } catch {
    return false
  }
}

function persistDismissal(): void {
  try {
    window.localStorage.setItem(DISMISS_KEY, 'true')
  } catch {
    // Sem storage o aviso volta a cada visita — melhor do que travar.
  }
}

export function InstallPromptBanner() {
  const { profile } = useProfile()
  const [visible, setVisible] = useState(false)
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null)

  // beforeinstallprompt chega após o hydration do módulo — guardo no estado.
  useEffect(() => {
    const handler = (event: Event) => {
      event.preventDefault()
      setInstallEvent(event as BeforeInstallPromptEvent)
    }
    window.addEventListener('beforeinstallprompt', handler)
    return () => window.removeEventListener('beforeinstallprompt', handler)
  }, [])

  const dismiss = useCallback(() => {
    persistDismissal()
    setVisible(false)
  }, [])

  useEffect(() => {
    if (profile !== 'tecnico' && profile !== 'parceiro') return
    if (wasDismissed() || alreadyInstalled()) return
    if (!isMobileDevice()) return
    setVisible(true)
  }, [profile, installEvent])

  const handleInstall = useCallback(async () => {
    if (installEvent) {
      await installEvent.prompt()
      persistDismissal()
      setVisible(false)
    } else {
      // Sem beforeinstallprompt (ex.: iPhone Safari): o aviso ensina o
      // caminho manual e NÃO marca como dispensado — reaparece na próxima.
      setVisible(false)
    }
  }, [installEvent])

  if (!visible) return null

  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-0 z-50 border-t border-[#B9D232]/40 bg-white p-3 shadow-[0_-4px_16px_rgba(0,0,0,0.08)]"
    >
      <div className="mx-auto flex max-w-[1440px] items-center gap-3">
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-[#111311]">Instalar no celular</p>
          <p className="truncate text-xs text-[#6B6B6B]">
            {installEvent
              ? 'Abra o Condutiva FSM em tela cheia, com ícone na tela inicial.'
              : 'No iPhone: Compartilhar → "Adicionar à Tela de Início".'}
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          onClick={handleInstall}
          className="shrink-0 gap-1.5 bg-[#4D7C0F] text-white hover:bg-[#3F670C]"
        >
          <Download className="size-4" aria-hidden="true" />
          Instalar
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          aria-label="Dispensar aviso de instalação"
          onClick={dismiss}
          className="shrink-0 gap-1.5 text-[#6B6B6B] hover:bg-[#F5F7EF] hover:text-[#111311]"
        >
          <X className="size-4" aria-hidden="true" />
        </Button>
      </div>
    </div>
  )
}
