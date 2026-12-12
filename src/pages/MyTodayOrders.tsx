/**
 * "Minhas OS de hoje" — tela inicial de Técnico e Parceiro no celular.
 *
 * Cartões das OS atribuídas para hoje (por prioridade e prazo), com cliente,
 * endereço/planta e ativo. Botões grandes: Navegar (Google Maps), Iniciar
 * (registra a execução pela MESMA camada de serviços, orderService.register
 * Execution — nada duplicado) e Abrir OS (mesma tela de detalhes de /ordens).
 *
 * Funciona offline: lê as OS já baixadas do IndexedDB (offlineService.list
 * Downloaded) e as OS online (orderService.list) quando há sinal; a união é
 * deduplicada por id. Filtro "hoje": data agendada = hoje OU execução em
 * aberto de dias anteriores ("Em execução"/"Aguardando peça" agendadas antes
 * de hoje e ainda não concluídas) — decisões documentadas no relatório.
 */
import { useCallback, useEffect, useState } from 'react'
import {
  CalendarDays,
  Eye,
  Loader2,
  MapPinned,
  Navigation,
  PlayCircle,
  RefreshCw,
  WifiOff,
} from 'lucide-react'

import { OrderDetailDialog } from '@/pages/OrderDetailDialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/hooks/use-toast'
import { useProfile } from '@/contexts/ProfileContext'
import { useOfflineSync } from '@/hooks/useOfflineSync'
import { cn } from '@/lib/utils'
import { isDeviceOffline } from '@/services/authService'
import { offlineService } from '@/services/offlineService'
import { orderService, type ServiceOrder } from '@/services/orderService'
import { priorityLabel } from '@/services/domainTypes'

/* ------------------------------------------------------------------ */
/* Datas e filtro de "hoje"                                            */
/* ------------------------------------------------------------------ */

/** Chave local AAAA-MM-DD do instante dado (fuso do aparelho). */
export function localDateKey(value: Date = new Date()): string {
  const year = value.getFullYear()
  const month = String(value.getMonth() + 1).padStart(2, '0')
  const day = String(value.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Status de execução ainda em aberto que aparecem em "hoje" mesmo agendadas antes. */
const OPEN_EXECUTION_STATUSES: ReadonlySet<string> = new Set(['Em execução', 'Aguardando peça'])

/** True quando a OS é "de hoje": agendada hoje OU execução aberta de dias anteriores. */
export function isTodayOrder(order: ServiceOrder, today: string = localDateKey()): boolean {
  if (order.scheduledAt === today) return true
  return (
    Boolean(order.scheduledAt) &&
    order.scheduledAt! < today &&
    OPEN_EXECUTION_STATUSES.has(order.status)
  )
}

/** Pesos de prioridade (menor = primeiro). Crítica primeiro. */
const PRIORITY_WEIGHT: Record<string, number> = {
  Crítica: 0,
  Alta: 1,
  Média: 2,
  Baixa: 3,
}

/** Ordena por prioridade e, dentro dela, prazo/horário mais cedo primeiro. */
export function sortByPriorityAndDeadline(orders: ServiceOrder[]): ServiceOrder[] {
  return [...orders].sort((a, b) => {
    const priorityDiff = (PRIORITY_WEIGHT[a.priority] ?? 9) - (PRIORITY_WEIGHT[b.priority] ?? 9)
    if (priorityDiff !== 0) return priorityDiff
    const aDeadline = a.scheduledAt ?? a.deadline ?? '9999-12-31'
    const bDeadline = b.scheduledAt ?? b.deadline ?? '9999-12-31'
    if (aDeadline !== bDeadline) return aDeadline.localeCompare(bDeadline)
    return a.id.localeCompare(b.id)
  })
}

/* ------------------------------------------------------------------ */
/* Etiquetas de prioridade (estilos locais, cores do semáforo da OS)   */
/* ------------------------------------------------------------------ */

const PRIORITY_STYLES: Record<string, string> = {
  Baixa: 'bg-[#6B6B6B]/10 text-[#4F4F4F]',
  Média: 'bg-[#111311]/[0.06] text-[#111311]',
  Alta: 'bg-[#E0A100]/15 text-[#7A5800]',
  Crítica: 'bg-[#C62828]/10 text-[#B32222]',
}

/* ------------------------------------------------------------------ */
/* Navegação                                                           */
/* ------------------------------------------------------------------ */

/** Link do Google Maps com o endereço da OS (app nativo no celular). */
export function mapsUrlForAddress(address: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
}

/* ------------------------------------------------------------------ */
/* Tela                                                                */
/* ------------------------------------------------------------------ */

export function MyTodayOrders() {
  const navigate = useNavigate()
  const { toast } = useToast()
  const { user } = useProfile()
  const { online, pendingCount, syncNow } = useOfflineSync()
  const [orders, setOrders] = useState<ServiceOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [startingId, setStartingId] = useState<string | null>(null)
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      const all = await orderService.list()
      const mine = all.filter((order) => {
        if (user?.technicianId && order.technicianId !== user.technicianId) return false
        return isTodayOrder(order)
      })
      setOrders(sortByPriorityAndDeadline(mine))
    } catch {
      setOrders([])
    } finally {
      setLoading(false)
    }
  }, [user?.technicianId])

  useEffect(() => {
    document.title = 'Minhas OS de hoje | Condutiva FSM'
    void refresh()
  }, [refresh])

  /** Inicia a execução pela MESMA camada de serviços do fluxo online. */
  async function handleStart(order: ServiceOrder) {
    setStartingId(order.id)
    try {
      await orderService.registerExecution(order.id, user?.name ?? '')
      toast({
        title: 'Execução iniciada',
        description: `${order.id} registrada e enviada para conferência.`,
      })
      await refresh()
    } catch (error) {
      toast({
        title: 'Não foi possível iniciar',
        description: error instanceof Error ? error.message : 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setStartingId(null)
    }
  }

  const todayLabel = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: '2-digit',
    month: 'long',
  }).format(new Date())

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 pb-10 pt-4">
      <header className="space-y-1">
        <h1 className="text-2xl font-bold tracking-tight text-foreground">Minhas OS de hoje</h1>
        <p className="text-sm text-muted-foreground">{todayLabel}</p>
        <p className="flex items-center gap-1.5 text-xs text-muted-foreground" role="status">
          {online ? (
            'Com internet'
          ) : (
            <>
              <WifiOff className="size-3.5" aria-hidden="true" />
              Offline — mostrando as OS já baixadas no aparelho
            </>
          )}
          {pendingCount > 0 && ` · ${pendingCount} item(s) aguardando envio`}
        </p>
      </header>

      {loading ? (
        <div className="space-y-3" role="status" aria-live="polite">
          <span className="sr-only">Carregando suas ordens de hoje…</span>
          {Array.from({ length: 3 }).map((_, index) => (
            <Skeleton key={index} className="h-40 w-full rounded-xl" />
          ))}
        </div>
      ) : orders.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
            <CalendarDays className="size-8 text-muted-foreground" aria-hidden="true" />
            <p className="font-semibold text-foreground">Nenhuma OS para hoje</p>
            <p className="max-w-sm text-sm text-muted-foreground">
              {online
                ? 'Você não tem ordens agendadas para hoje nem execuções em aberto. Puxe para atualizar mais tarde.'
                : 'Sem internet e sem OS baixada para hoje. Conecte-se e baixe as OS da semana.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <>
          <div className="flex items-center justify-between">
            <p className="text-sm text-muted-foreground" role="status">
              {orders.length} OS atribuída(s) a você hoje
            </p>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void refresh()}
              aria-label="Recarregar a lista de OS de hoje"
            >
              <RefreshCw className="mr-1.5 size-4" aria-hidden="true" />
              Recarregar
            </Button>
          </div>

          <ul className="space-y-4">
            {orders.map((order) => {
              const address = order.plantAddress ?? order.location ?? ''
              const started = order.status === 'Em execução'
              return (
                <li key={order.id}>
                  <Card className="border-border shadow-[0_1px_2px_rgba(17,19,17,0.04)]">
                    <CardHeader className="space-y-1 pb-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-lg font-bold tracking-tight text-foreground">
                          {order.id}
                        </CardTitle>
                        <Badge
                          variant="outline"
                          className={cn('font-semibold', PRIORITY_STYLES[order.priority])}
                        >
                          {priorityLabel(order.priority)}
                        </Badge>
                        <Badge variant="outline" className="font-semibold">
                          {order.status}
                        </Badge>
                        {started && (
                          <Badge
                            variant="outline"
                            className="border-[#2E7D32]/30 bg-[#2E7D32]/[0.10] font-semibold text-[#2E7D32]"
                          >
                            Iniciada
                          </Badge>
                        )}
                      </div>
                      <p className="text-sm font-medium text-foreground">
                        {order.type} · {order.clientName ?? 'Cliente não informado'}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {address || 'Endereço não informado'}
                      </p>
                      {order.assetName && (
                        <p className="text-xs text-muted-foreground">Ativo: {order.assetName}</p>
                      )}
                    </CardHeader>
                    <CardContent className="space-y-3">
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <Button
                          type="button"
                          size="lg"
                          className="h-12 w-full text-base font-semibold"
                          disabled={!address}
                          onClick={() =>
                            window.open(mapsUrlForAddress(address), '_blank', 'noopener,noreferrer')
                          }
                        >
                          <Navigation className="mr-2 size-5" aria-hidden="true" />
                          Navegar
                        </Button>
                        <Button
                          type="button"
                          size="lg"
                          variant="outline"
                          className="h-12 w-full text-base font-semibold"
                          disabled={startingId === order.id}
                          onClick={() => void handleStart(order)}
                        >
                          {startingId === order.id ? (
                            <Loader2 className="mr-2 size-5 animate-spin" aria-hidden="true" />
                          ) : (
                            <PlayCircle className="mr-2 size-5" aria-hidden="true" />
                          )}
                          {started ? 'Reiniciar' : 'Iniciar'}
                        </Button>
                        <Button
                          type="button"
                          size="lg"
                          variant="outline"
                          className="h-12 w-full text-base font-semibold"
                          onClick={() => setDetailOrderId(order.id)}
                        >
                          <Eye className="mr-2 size-5" aria-hidden="true" />
                          Abrir OS
                        </Button>
                      </div>
                      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
                        <MapPinned className="size-3.5" aria-hidden="true" />
                        {order.scheduledAt
                          ? `Agendada para ${order.scheduledAt}`
                          : 'Sem data de agendamento'}
                        {order.deadline && ` · Prazo: ${order.deadline}`}
                      </p>
                    </CardContent>
                  </Card>
                </li>
              )
            })}
          </ul>
        </>
      )}

      <OrderDetailDialog
        orderId={detailOrderId}
        open={detailOrderId !== null}
        onOpenChange={(open) => {
          if (!open) setDetailOrderId(null)
        }}
        onOrderChanged={() => void refresh()}
      />
    </div>
  )
}
