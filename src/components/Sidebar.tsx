import { useEffect, useState } from 'react'
import {
  BarChart3,
  Boxes,
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  LayoutDashboard,
  Settings,
  Users,
  UsersRound,
} from 'lucide-react'

import logo from '@/assets/logo-3c9c0.jpg'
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

const navItems = [
  { label: 'Painel', icon: LayoutDashboard, active: true },
  { label: 'Ordens de Serviço', icon: ClipboardList },
  { label: 'Clientes', icon: UsersRound },
  { label: 'Agenda', icon: CalendarDays },
  { label: 'Equipe', icon: Users },
  { label: 'Estoque & Peças', icon: Boxes },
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
      <div className="flex h-full flex-col bg-[#181D14] text-[#C9D1C0]">
        <div
          className={cn(
            'flex items-center border-b border-white/10 p-3',
            compact ? 'justify-center' : 'gap-2',
          )}
        >
          <a
            href="/"
            aria-label="Condutiva FSM — Painel"
            onClick={mobile ? onMobileClose : undefined}
            className={cn(
              'flex min-h-12 items-center rounded-xl bg-[#FAFBF7] shadow-sm ring-offset-[#181D14] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A2C617] focus-visible:ring-offset-2',
              compact ? 'w-12 justify-center overflow-hidden p-1.5' : 'flex-1 px-3 py-2',
            )}
          >
            <img
              src={logo}
              alt="Condutiva Tecnologia"
              width={305}
              height={75}
              className={cn(
                'h-auto object-contain',
                compact ? 'w-36 max-w-none object-left' : 'w-full',
              )}
              fetchPriority="high"
            />
          </a>
        </div>

        <nav
          aria-label={mobile ? 'Principal no menu móvel' : 'Principal'}
          className="flex-1 overflow-y-auto px-2 py-5"
        >
          <ul className="space-y-1.5">
            {navItems.map((item) => {
              const Icon = item.icon
              const control = (
                <button
                  type="button"
                  aria-current={item.active ? 'page' : undefined}
                  aria-label={compact ? item.label : undefined}
                  onClick={() => {
                    if (!item.active) onComingSoon()
                    if (mobile) onMobileClose()
                  }}
                  className={cn(
                    'relative flex min-h-11 w-full items-center rounded-lg text-left text-sm font-medium transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#A2C617] focus-visible:ring-offset-2 focus-visible:ring-offset-[#181D14]',
                    compact ? 'justify-center px-2' : 'gap-3 px-3',
                    item.active
                      ? 'bg-[#A2C617]/15 text-white before:absolute before:-left-2 before:top-2 before:bottom-2 before:w-1 before:rounded-r-full before:bg-[#A2C617]'
                      : 'text-[#C9D1C0] opacity-75 hover:bg-white/[0.07] hover:opacity-100',
                  )}
                >
                  <Icon className="size-5 shrink-0" aria-hidden="true" />
                  {!compact && <span className="flex-1">{item.label}</span>}
                  {!compact && !item.active && (
                    <span className="rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-wide text-[#C9D1C0]">
                      Em breve
                    </span>
                  )}
                </button>
              )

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

        <div className="space-y-3 border-t border-white/10 p-3">
          {!compact && (
            <div className="rounded-xl border border-[#A2C617]/20 bg-[#A2C617]/[0.08] p-3">
              <div className="mb-2 flex items-center gap-2 text-xs font-semibold text-white">
                <span className="size-2 rounded-full bg-[#A2C617]" aria-hidden="true" />
                Modo demonstração
              </div>
              <p className="text-xs leading-relaxed text-[#AEB7A5]">
                Dados locais, não persistidos
              </p>
              <p className="mt-2 text-[0.6875rem] text-[#7A8574]">Condutiva FSM v0.1</p>
            </div>
          )}
          {!mobile && (
            <Button
              type="button"
              variant="ghost"
              className={cn(
                'hidden min-h-11 w-full text-[#C9D1C0] hover:bg-white/10 hover:text-white md:flex',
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
          'fixed inset-y-0 left-0 z-40 hidden border-r border-black/10 shadow-xl transition-[width] duration-300 motion-reduce:transition-none md:block',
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
        <SheetContent side="left" className="w-[min(20rem,88vw)] border-0 p-0 md:hidden">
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
