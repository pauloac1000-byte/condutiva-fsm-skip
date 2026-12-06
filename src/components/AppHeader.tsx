import { useEffect, useMemo, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import {
  Bell,
  Check,
  CheckCheck,
  ChevronDown,
  CircleAlert,
  CloudUpload,
  FilePlus2,
  Menu,
  ShieldCheck,
  UserRound,
  Wifi,
  WifiOff,
} from 'lucide-react'

import logo from '@/assets/logo-condutiva-fsm-d909b.png'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { alertService, type OperationalAlert } from '@/services/alertService'
import { sessionService, type SimulatedUser } from '@/services/sessionService'
import { useProfile, type DashboardPeriod } from '@/contexts/ProfileContext'
import { useOfflineSync } from '@/hooks/useOfflineSync'
import { SYNC_KIND_LABELS } from '@/services/offlineService'

const severityClasses = {
  info: 'bg-[#6B6B6B]',
  warning: 'bg-[#E0A100]',
  danger: 'bg-[#C62828]',
}

interface AppHeaderProps {
  onOpenMenu: () => void
  alertsVersion: number
  onAlertsChanged: () => void
}

export function AppHeader({ onOpenMenu, alertsVersion, onAlertsChanged }: AppHeaderProps) {
  const { profile, user, period, setPeriod, setProfile, loading } = useProfile()
  const location = useLocation()
  const { toast } = useToast()
  const [profiles, setProfiles] = useState<SimulatedUser[]>([])
  const [alerts, setAlerts] = useState<OperationalAlert[]>([])
  const [alertsLoading, setAlertsLoading] = useState(true)
  const { online, pendingCount, pendingItems, syncing, syncNow } = useOfflineSync()

  useEffect(() => {
    let active = true
    async function loadProfiles() {
      const result = await sessionService.listProfiles()
      if (active) setProfiles(result)
    }
    void loadProfiles()
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    let active = true
    setAlertsLoading(true)
    alertService
      .listUnread()
      .then((result) => {
        if (active) setAlerts(result)
      })
      .catch(() => {
        toast({ title: 'Não foi possível carregar os alertas.', variant: 'destructive' })
      })
      .finally(() => {
        if (active) setAlertsLoading(false)
      })
    return () => {
      active = false
    }
  }, [alertsVersion, toast])

  const formattedDate = useMemo(
    () =>
      new Intl.DateTimeFormat('pt-BR', {
        weekday: 'long',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
      })
        .format(new Date())
        .replace('.', ''),
    [],
  )

  async function changeProfile(nextProfile: SimulatedUser) {
    if (nextProfile.profile === profile) return
    try {
      await setProfile(nextProfile.profile)
      toast({
        title: `Perfil alterado para ${nextProfile.profileName}`,
        description: `Agora você está navegando como ${nextProfile.name}.`,
      })
    } catch {
      toast({ title: 'Não foi possível alterar o perfil.', variant: 'destructive' })
    }
  }

  async function markRead(id: string) {
    try {
      await alertService.markAsRead(id)
      onAlertsChanged()
      toast({ title: 'Alerta marcado como lido.' })
    } catch {
      toast({ title: 'Não foi possível atualizar o alerta.', variant: 'destructive' })
    }
  }

  async function markAllRead() {
    try {
      await alertService.markAllAsRead()
      onAlertsChanged()
      toast({ title: 'Todos os alertas foram marcados como lidos.' })
    } catch {
      toast({ title: 'Não foi possível atualizar os alertas.', variant: 'destructive' })
    }
  }

  return (
    <header className="sticky top-0 z-30 border-b border-border/80 bg-background/90 px-4 py-3 backdrop-blur-xl sm:px-6 lg:px-8">
      <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Button
            type="button"
            variant="outline"
            size="icon"
            className="shrink-0 md:hidden"
            aria-label="Abrir menu"
            onClick={onOpenMenu}
          >
            <Menu aria-hidden="true" />
          </Button>
          <img
            src={logo}
            alt="Condutiva tecnologia — Serviços FSM"
            width={800}
            height={459}
            className="h-10 w-auto shrink-0 self-center object-contain"
            fetchPriority="high"
          />
          <div className="min-w-0 border-l border-[#DFE3D4] pl-3">
            <p className="font-display text-lg font-bold leading-tight text-foreground">Painel</p>
            <p className="hidden text-xs capitalize text-muted-foreground sm:block">
              {formattedDate}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          {(profile === 'gestor' || profile === 'comercial') &&
            location.pathname !== '/ordens/nova' && (
              <Button
                asChild
                className="hidden min-h-9 gap-1.5 px-3 text-xs font-semibold md:inline-flex"
              >
                <Link to="/ordens/nova">
                  <FilePlus2 className="size-4" aria-hidden="true" />
                  Nova OS
                </Link>
              </Button>
            )}

          {profile !== 'tecnico' && profile !== 'parceiro' && (
            <div
              className="hidden rounded-lg border border-border bg-card p-1 md:flex"
              aria-label="Período do painel"
            >
              {([7, 30, 90] as DashboardPeriod[]).map((item) => (
                <button
                  type="button"
                  key={item}
                  aria-pressed={period === item}
                  onClick={() => setPeriod(item)}
                  className={cn(
                    'min-h-9 rounded-md px-3 text-xs font-semibold transition-colors duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
                    period === item
                      ? 'bg-primary text-primary-foreground shadow-sm'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground',
                  )}
                >
                  {item} dias
                </button>
              ))}
            </div>
          )}

          {/* Estado de conexão (discreto) + fila de sincronização offline */}
          <div className="flex items-center gap-2">
            <span
              className={cn(
                'hidden items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium sm:flex',
                online
                  ? 'border-border bg-card text-muted-foreground'
                  : 'border-[#E0A100]/40 bg-[#E0A100]/10 text-[#8A6100]',
              )}
            >
              {online ? (
                <Wifi className="size-3.5" aria-hidden="true" />
              ) : (
                <WifiOff className="size-3.5" aria-hidden="true" />
              )}
              {online ? 'Online' : 'Offline'}
            </span>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  className="relative"
                  aria-label={
                    pendingCount > 0
                      ? `${pendingCount} registro${pendingCount === 1 ? '' : 's'} pendente${pendingCount === 1 ? '' : 's'} de sincronização`
                      : 'Sincronização offline: nada pendente'
                  }
                >
                  <CloudUpload aria-hidden="true" />
                  {pendingCount > 0 && (
                    <span className="absolute -right-1.5 -top-1.5 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[#B9D232] px-1 text-[0.625rem] font-bold text-[#2F3A05] ring-2 ring-background">
                      {pendingCount}
                    </span>
                  )}
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
                <div className="flex items-center justify-between gap-3 px-4 py-3">
                  <div>
                    <DropdownMenuLabel className="p-0 text-sm">
                      Sincronização offline
                    </DropdownMenuLabel>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {pendingCount === 0
                        ? 'Nada pendente de envio.'
                        : `${pendingCount} registro${pendingCount === 1 ? '' : 's'} pendente${pendingCount === 1 ? '' : 's'} de envio.`}
                    </p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-auto py-1 text-xs"
                    disabled={!online || pendingCount === 0 || syncing}
                    onClick={() => void syncNow()}
                  >
                    <CloudUpload className="mr-1.5 size-4" aria-hidden="true" />
                    {syncing ? 'Enviando…' : 'Sincronizar'}
                  </Button>
                </div>
                <DropdownMenuSeparator className="m-0" />
                {pendingCount === 0 ? (
                  <p className="px-4 py-6 text-center text-xs text-muted-foreground">
                    Registros salvos no aparelho aparecem aqui para envio.
                  </p>
                ) : (
                  <div className="max-h-[min(20rem,60vh)] overflow-y-auto p-2">
                    {pendingItems.map((item) => (
                      <div key={item.id} className="mb-1 rounded-lg p-3 hover:bg-muted/70">
                        <p className="text-sm font-semibold text-foreground">
                          {SYNC_KIND_LABELS[item.kind]}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          OS {item.orderId} · salvo às{' '}
                          {new Date(item.savedAt).toLocaleTimeString('pt-BR', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}{' '}
                          por {item.savedBy}
                        </p>
                      </div>
                    ))}
                  </div>
                )}
              </DropdownMenuContent>
            </DropdownMenu>
          </div>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                size="icon"
                className="relative"
                aria-label={`Notificações: ${alerts.length} não lidas`}
              >
                <Bell aria-hidden="true" />
                {alerts.length > 0 && (
                  <span className="absolute -right-1.5 -top-1.5 flex min-h-5 min-w-5 items-center justify-center rounded-full bg-[#C62828] px-1 text-[0.625rem] font-bold text-white ring-2 ring-background">
                    {alerts.length}
                  </span>
                )}
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[min(24rem,calc(100vw-2rem))] p-0">
              <div className="flex items-center justify-between gap-3 px-4 py-3">
                <div>
                  <DropdownMenuLabel className="p-0 text-sm">Notificações</DropdownMenuLabel>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {alerts.length} alerta{alerts.length === 1 ? '' : 's'} não lido
                    {alerts.length === 1 ? '' : 's'}
                  </p>
                </div>
                {alerts.length > 0 && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-auto py-1 text-xs"
                    onClick={markAllRead}
                  >
                    <CheckCheck className="mr-1.5 size-4" aria-hidden="true" />
                    Marcar todas
                  </Button>
                )}
              </div>
              <DropdownMenuSeparator className="m-0" />
              <div className="max-h-[min(25rem,70vh)] overflow-y-auto p-2">
                {alertsLoading ? (
                  <div className="space-y-2 p-2">
                    {[1, 2, 3].map((item) => (
                      <Skeleton key={item} className="h-20 w-full rounded-lg" />
                    ))}
                  </div>
                ) : alerts.length === 0 ? (
                  <div className="flex min-h-36 flex-col items-center justify-center px-6 py-8 text-center">
                    <ShieldCheck className="mb-3 size-8 text-[#2E7D32]" aria-hidden="true" />
                    <p className="text-sm font-semibold">Tudo em dia por aqui</p>
                    <p className="mt-1 text-xs text-muted-foreground">Não há alertas pendentes.</p>
                  </div>
                ) : (
                  alerts.map((alert) => (
                    <div
                      key={alert.id}
                      className="mb-1 flex gap-3 rounded-lg p-3 hover:bg-muted/70"
                    >
                      <span
                        className={cn(
                          'mt-1.5 size-2.5 shrink-0 rounded-full',
                          severityClasses[alert.severity],
                        )}
                        aria-hidden="true"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-foreground">{alert.title}</p>
                        <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
                          {alert.description}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="size-8 shrink-0"
                        aria-label={`Marcar ${alert.title} como lido`}
                        onClick={() => void markRead(alert.id)}
                      >
                        <Check className="size-4" aria-hidden="true" />
                      </Button>
                    </div>
                  ))
                )}
              </div>
            </DropdownMenuContent>
          </DropdownMenu>

          <DropdownMenu>
            <DropdownMenuTrigger asChild>
              <Button
                type="button"
                variant="outline"
                className="min-h-11 gap-2 rounded-xl border-border bg-card px-2.5 sm:px-3"
                aria-label="Selecionar perfil simulado"
              >
                <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary/20 text-xs font-bold text-primary-foreground">
                  {loading ? '··' : (user?.initials ?? '--')}
                </span>
                <span className="hidden min-w-0 text-left sm:block">
                  <span className="block text-xs font-bold leading-tight text-foreground">
                    {loading ? 'Carregando…' : user?.profileName}
                  </span>
                  <span className="block max-w-28 truncate text-[0.6875rem] font-normal text-muted-foreground">
                    {user?.name}
                  </span>
                </span>
                <ChevronDown
                  className="hidden size-4 text-muted-foreground sm:block"
                  aria-hidden="true"
                />
              </Button>
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-[min(22rem,calc(100vw-2rem))]">
              <DropdownMenuLabel>Alternar perfil</DropdownMenuLabel>
              <p className="px-2 pb-2 text-xs text-muted-foreground">
                Simule como cada função enxerga a operação.
              </p>
              <DropdownMenuSeparator />
              {profiles.map((item) => (
                <DropdownMenuItem
                  key={item.profile}
                  onSelect={() => void changeProfile(item)}
                  className="items-start gap-3 py-3"
                >
                  <span
                    className={cn(
                      'mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-full',
                      item.profile === profile
                        ? 'bg-primary/20 text-primary-foreground'
                        : 'bg-muted text-muted-foreground',
                    )}
                  >
                    {item.profile === 'parceiro' ? (
                      <ShieldCheck className="size-4" aria-hidden="true" />
                    ) : item.profile === 'gestor' ? (
                      <CircleAlert className="size-4" aria-hidden="true" />
                    ) : (
                      <UserRound className="size-4" aria-hidden="true" />
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex items-center justify-between gap-2 text-sm font-semibold text-foreground">
                      {item.profileName}
                      {item.profile === profile && (
                        <Check
                          className="size-4 text-primary-foreground"
                          aria-label="Perfil ativo"
                        />
                      )}
                    </span>
                    <span className="mt-0.5 block text-xs font-normal leading-relaxed text-muted-foreground">
                      {item.description}
                    </span>
                  </span>
                </DropdownMenuItem>
              ))}
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>
    </header>
  )
}
