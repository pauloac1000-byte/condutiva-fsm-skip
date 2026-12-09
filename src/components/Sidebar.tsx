import { useEffect, useState, type ReactNode } from 'react'
import {
  BarChart3,
  Boxes,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  FileCheck2,
  Handshake,
  LayoutDashboard,
  Package,
  Settings,
  Users,
  UsersRound,
  Wrench,
} from 'lucide-react'

import logo from '@/assets/logo-condutiva-fsm-d909b.png'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { Link } from 'react-router-dom'
import { useProfile } from '@/contexts/ProfileContext'
import type { ProfileRole } from '@/services/sessionService'

const navItems: Array<{
  label: string
  icon: typeof LayoutDashboard
  href?: string
  active?: boolean
  /** Perfis que veem o item; ausente = todos. */
  profiles?: ProfileRole[]
}> = [
  { label: 'Painel', icon: LayoutDashboard, active: true },
  { label: 'Ordens de Serviço', icon: ClipboardList, href: '/ordens' },
  { label: 'Clientes', icon: UsersRound, href: '/clientes' },
  { label: 'Ativos', icon: Package, href: '/ativos' },
  { label: 'Serviços', icon: Wrench, href: '/catalogo-servicos' },
  { label: 'Contratos', icon: FileCheck2, href: '/contratos' },
  { label: 'Agenda', icon: CalendarDays, href: '/agenda' },
  {
    label: 'Rede de Parceiros',
    icon: Handshake,
    href: '/rede-parceiros',
    profiles: ['gestor', 'lider', 'comercial'],
  },
  { label: 'Equipe', icon: Users },
  {
    label: 'Estoque & Peças',
    icon: Boxes,
    href: '/estoque',
    profiles: ['gestor', 'lider', 'tecnico', 'comercial'],
  },
  { label: 'Relatórios', icon: BarChart3 },
  { label: 'Configurações', icon: Settings },
]

interface SidebarProps {
  mobileOpen: boolean
  onMobileClose: () => void
  onComingSoon: () => void
}

const STORAGE_KEY = 'condutiva-fsm-sidebar-collapsed'

export function Sidebar({ mobileOpen, onMobileClose, onComingSoon }: SidebarProps) {
  const { profile } = useProfile()
  const [collapsed, setCollapsed] = useState(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY)
      if (stored !== null) return stored === 'true'
      return window.matchMedia('(max-width: 1023px)').matches
    } catch {
      return false
    }
  })

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(collapsed))
    } catch {
      // O menu continua funcional sem persistência local.
    }
  }, [collapsed])

  function renderPanel(compact: boolean, mobile = false) {
    return (
      <div className="flex h-full flex-col bg-white text-[#111311]">
        <div
          className={cn(
            'flex items-center border-b border-[#DFE3D4] bg-white p-3',
            compact ? 'justify-center' : 'gap-2',
          )}
        >
          <Link
            to="/"
            aria-label="Condutiva FSM — Painel"
            onClick={mobile ? onMobileClose : undefined}
            className={cn(
              'flex min-h-12 items-center rounded-xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4D7C0F] focus-visible:ring-offset-2 focus-visible:ring-offset-white',
              compact ? 'w-12 justify-center overflow-hidden p-1.5' : 'flex-1 px-3 py-2',
            )}
          >
            <img
              src={logo}
              alt="Condutiva tecnologia — Serviços FSM"
              width={800}
              height={459}
              className={cn(
                'h-auto w-auto max-w-full object-contain',
                compact ? 'max-h-9 object-left' : 'max-h-12',
              )}
              fetchPriority="high"
            />
          </Link>
        </div>

        <nav
          aria-label={mobile ? 'Principal no menu móvel' : 'Principal'}
          className="flex-1 overflow-y-auto px-2 py-5"
        >
          <ul className="space-y-1.5">
            {navItems
              .filter((item) => !item.profiles || item.profiles.includes(profile))
              .map((item) => {
                const Icon = item.icon
                const navLinkClass = cn(
                  'relative flex min-h-11 w-full items-center rounded-lg text-left text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4D7C0F] focus-visible:ring-offset-2 focus-visible:ring-offset-white',
                  compact ? 'justify-center px-2' : 'gap-3 px-3',
                  item.active
                    ? 'bg-[#B9D232]/15 text-[#111311] font-semibold before:absolute before:-left-2 before:top-2 before:bottom-2 before:w-1 before:rounded-r-full before:bg-[#B9D232]'
                    : 'text-[#6B6B6B] hover:bg-[#F5F7EF] hover:text-[#111311]',
                )

                let control: ReactNode
                if (item.href) {
                  control = (
                    <Link
                      to={item.href}
                      aria-label={compact ? item.label : undefined}
                      onClick={mobile ? onMobileClose : undefined}
                      className={navLinkClass}
                    >
                      <Icon className="size-5 shrink-0" aria-hidden="true" />
                      {!compact && <span className="flex-1">{item.label}</span>}
                    </Link>
                  )
                } else {
                  control = (
                    <button
                      type="button"
                      aria-current={item.active ? 'page' : undefined}
                      aria-label={compact ? item.label : undefined}
                      onClick={() => {
                        if (!item.active) onComingSoon()
                        if (mobile) onMobileClose()
                      }}
                      className={navLinkClass}
                    >
                      <Icon className="size-5 shrink-0" aria-hidden="true" />
                      {!compact && <span className="flex-1">{item.label}</span>}
                      {!compact && !item.active && (
                        <span className="rounded-full border border-[#DFE3D4] bg-[#F5F7EF] px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-wide text-[#6B6B6B]">
                          Em breve
                        </span>
                      )}
                    </button>
                  )
                }

                return (
                  <li key={item.label}>
                    {compact ? (
                      <Tooltip>
                        <TooltipTrigger asChild>{control}</TooltipTrigger>
                        <TooltipContent side="right">
                          <p>
                            {item.label}
                            {!item.active ? ' · Em breve' : ''}
                          </p>
                        </TooltipContent>
                      </Tooltip>
                    ) : (
                      control
                    )}
                  </li>
                )
              })}
          </ul>
        </nav>

        <div className="space-y-3 border-t border-[#DFE3D4] p-3">
          {!compact && (
            <div className="rounded-xl border border-[#B9D232]/30 bg-[#B9D232]/[0.08] p-3">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-[#111311]">
                <span className="size-2 rounded-full bg-[#B9D232]" aria-hidden="true" />
                Banco conectado
              </div>
              <p className="text-xs leading-relaxed text-[#6B6B6B]">
                Dados sincronizados com o servidor
              </p>
              <p className="mt-2 text-[0.6875rem] text-[#6B6B6B]">Condutiva FSM v0.1</p>
            </div>
          )}
          {!mobile && (
            <Button
              type="button"
              variant="ghost"
              className={cn(
                'hidden min-h-11 w-full text-[#111311] hover:bg-[#F5F7EF] hover:text-[#111311] md:flex',
                compact ? 'justify-center px-2' : 'justify-between',
              )}
              aria-label={compact ? 'Expandir menu lateral' : 'Recolher menu lateral'}
              onClick={() => setCollapsed((value) => !value)}
            >
              {!compact && <span>Recolher menu</span>}
              {compact ? <ChevronRight aria-hidden="true" /> : <ChevronLeft aria-hidden="true" />}
            </Button>
          )}
        </div>
      </div>
    )
  }

  return (
    <TooltipProvider delayDuration={200}>
      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-40 hidden border-r border-[#DFE3D4] bg-white shadow-sm transition-[width] duration-300 motion-reduce:transition-none md:block',
          collapsed ? 'w-[72px]' : 'w-64',
        )}
      >
        {renderPanel(collapsed)}
      </aside>
      <Sheet
        open={mobileOpen}
        onOpenChange={(open) => {
          if (!open) onMobileClose()
        }}
      >
        <SheetContent side="left" className="w-[min(20rem,88vw)] border-0 bg-white p-0 md:hidden">
          <SheetHeader className="sr-only">
            <SheetTitle>Menu principal</SheetTitle>
            <SheetDescription>
              Acesse o Painel e conheça os módulos futuros do Condutiva FSM.
            </SheetDescription>
          </SheetHeader>
          {renderPanel(false, true)}
        </SheetContent>
      </Sheet>
      <div
        className={cn(
          'hidden shrink-0 transition-[width] duration-300 motion-reduce:transition-none md:block',
          collapsed ? 'w-[72px]' : 'w-64',
        )}
      />
    </TooltipProvider>
  )
}
