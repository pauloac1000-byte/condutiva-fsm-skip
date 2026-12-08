import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'

import { AppHeader } from '@/components/AppHeader'
import { Sidebar } from '@/components/Sidebar'
import { Toaster } from '@/components/ui/toaster'
import { useToast } from '@/hooks/use-toast'

interface LayoutProps {
  children: ReactNode
  alertsVersion: number
  onAlertsChanged: () => void
}

export default function Layout({ children, alertsVersion, onAlertsChanged }: LayoutProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)
  const mainRef = useRef<HTMLElement>(null)
  const { toast } = useToast()

  useEffect(() => {
    if (!mobileMenuOpen) return
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setMobileMenuOpen(false)
    }
    window.addEventListener('keydown', handleEscape)
    return () => window.removeEventListener('keydown', handleEscape)
  }, [mobileMenuOpen])

  const showComingSoon = useCallback(() => {
    toast({ title: 'Módulo em desenvolvimento — disponível em breve.' })
  }, [toast])

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <a
        href="#conteudo-principal"
        className="fixed left-4 top-4 z-[100] -translate-y-24 rounded-md bg-card px-4 py-2 text-sm font-semibold shadow-lg focus:translate-y-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      >
        Pular para o conteúdo
      </a>
      <div className="flex min-h-dvh">
        <Sidebar
          mobileOpen={mobileMenuOpen}
          onMobileClose={() => setMobileMenuOpen(false)}
          onComingSoon={showComingSoon}
        />
        <div className="min-w-0 flex-1">
          <AppHeader
            onMenuClick={() => setMobileMenuOpen(true)}
            alertsVersion={alertsVersion}
            onAlertsChanged={onAlertsChanged}
          />
          <main
            id="conteudo-principal"
            ref={mainRef}
            tabIndex={-1}
            className="mx-auto w-full max-w-[1440px] px-4 py-6 focus:outline-none sm:px-6 lg:px-8 lg:py-8"
          >
            {children}
          </main>
        </div>
      </div>
      <Toaster />
    </div>
  )
}
