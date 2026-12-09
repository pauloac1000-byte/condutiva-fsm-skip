import { useCallback, useEffect, useMemo, useState, type DragEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  CalendarX2,
  ChevronLeft,
  ChevronRight,
  Hand,
  Loader2,
  MousePointerClick,
  Plus,
  Route,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { useToast } from '@/hooks/use-toast'
import { useProfile } from '@/contexts/ProfileContext'
import { SlaBadge, formatDate } from '@/components/dashboard/DashboardPrimitives'
import { cn } from '@/lib/utils'
import { priorityLabel } from '@/data/exampleData'
import type { Priority } from '@/data/exampleData'
import {
  agendaService,
  canEditAgenda,
  WEEK_DAYS,
  agendaBoardKey,
  agendaBoardKeyForOrder,
  dayLabel,
  addDaysKey,
  weekStartKey,
  type BoardOrder,
  type BoardTechnician,
} from '@/services/agendaService'
import { TripPlanningDialog } from '@/pages/AgendaTripDialog'

/** Cores de prioridade dos blocos (mesmas da tela de OS). */
const PRIORITY_BLOCK_STYLES: Record<Priority, string> = {
  Baixa: 'border-[#6B6B6B]/40 bg-[#6B6B6B]/10 text-[#4F4F4F]',
  Média: 'border-[#111311]/25 bg-[#111311]/[0.06] text-[#111311]',
  Alta: 'border-[#E0A100]/50 bg-[#E0A100]/[0.16] text-[#7A5800]',
  Crítica: 'border-[#C62828]/50 bg-[#C62828]/[0.14] text-[#B32222]',
}

const PRIORITY_DOT: Record<Priority, string> = {
  Baixa: 'bg-[#6B6B6B]',
  Média: 'bg-[#111311]',
  Alta: 'bg-[#E0A100]',
  Crítica: 'bg-[#C62828]',
}

function shortClient(order: BoardOrder): string {
  const name = order.clientName?.trim() || 'Cliente'
  const plant = order.plantName?.trim()
  return plant ? `${name} · ${plant}` : name
}

export default function AgendaPage() {
  const { toast } = useToast()
  const { user } = useProfile()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [orders, setOrders] = useState<BoardOrder[]>([])
  const [technicians, setTechnicians] = useState<BoardTechnician[]>([])
  const [weekStart, setWeekStart] = useState(() => weekStartKey(new Date()))
  const [error, setError] = useState<string | null>(null)
  // Mobile: OS pendente selecionada por toque; toque numa célula agenda.
  const [selectedId, setSelectedId] = useState<string | null>(null)
  // Viagem regional: célula alvo da OS selecionada enquanto o diálogo está aberto.
  const [tripTarget, setTripTarget] = useState<{ technicianId: string; date: string } | null>(null)
  const canEdit = canEditAgenda()

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const result = await agendaService.board()
      setOrders(result.orders)
      setTechnicians(result.technicians)
      setError(null)
    } catch (loadError) {
      setError(
        loadError instanceof Error
          ? loadError.message
          : 'Não foi possível carregar a agenda da equipe.',
      )
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    document.title = 'Agenda da equipe | Condutiva FSM'
  }, [])

  useEffect(() => {
    void load()
  }, [load])

  const weekDays = useMemo(() => {
    return WEEK_DAYS.map((day, index) => {
      const dateKey = addDaysKey(weekStart, index)
      return { day, dateKey, label: dayLabel(dateKey) }
    })
  }, [weekStart])

  const scheduled = useMemo(() => orders.filter((order) => order.scheduledAt), [orders])
  const pending = useMemo(() => orders.filter((order) => !order.scheduledAt), [orders])

  const scheduledByCell = useMemo(() => {
    const map = new Map<string, BoardOrder[]>()
    for (const order of scheduled) {
      const key = agendaBoardKeyForOrder(order)
      const list = map.get(key)
      if (list) list.push(order)
      else map.set(key, [order])
    }
    return map
  }, [scheduled])

  async function move(orderId: string, technicianId: string, date: string) {
    if (!canEdit || saving) return
    const order = orders.find((item) => item.id === orderId)
    if (!order) return
    const technician = technicians.find((item) => item.id === technicianId)
    const already = order.scheduledAt === date && order.technicianId === technicianId
    if (already) return
    setSaving(true)
    try {
      await agendaService.schedule(orderId, technicianId, technician?.name ?? technicianId, date)
      await load()
      setSelectedId(null)
      toast({
        title: `OS ${orderId} agendada`,
        description: `${technician?.name ?? 'Técnico'} · ${formatDate(date)} · duração padrão de 1 dia.`,
      })
    } catch (scheduleError) {
      toast({
        title: 'Não foi possível agendar a OS',
        description:
          scheduleError instanceof Error ? scheduleError.message : 'Tente novamente em instantes.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  /** Abre o diálogo "Viagem regional" para a OS selecionada na célula tocada. */
  function openTripPlanner(technicianId: string, date: string) {
    if (!canEdit || saving || !selectedId) return
    setTripTarget({ technicianId, date })
  }

  async function removeFromBoard(orderId: string) {
    if (!canEdit || saving) return
    setSaving(true)
    try {
      await agendaService.unschedule(orderId)
      await load()
      toast({
        title: `OS ${orderId} removida da agenda`,
        description: 'A ordem voltou para a fila de pendentes.',
      })
    } catch (removeError) {
      toast({
        title: 'Não foi possível remover a OS',
        description:
          removeError instanceof Error ? removeError.message : 'Tente novamente em instantes.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  function clearSelection() {
    setSelectedId(null)
  }

  if (loading) {
    return (
      <div className="space-y-6" aria-busy="true" aria-live="polite">
        <Skeleton className="h-8 w-64" />
        <div className="grid gap-4 lg:grid-cols-[1fr_320px]">
          <Skeleton className="h-[420px] w-full" />
          <Skeleton className="h-[420px] w-full" />
        </div>
        <span className="sr-only">Carregando agenda da equipe…</span>
      </div>
    )
  }

  if (error) {
    return (
      <Card>
        <CardContent className="p-8 text-center text-sm text-muted-foreground">{error}</CardContent>
      </Card>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Agenda
          </p>
          <h1 className="mt-1 text-2xl font-bold text-foreground md:text-3xl">Agenda da equipe</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Distribua as ordens de serviço entre os técnicos. Cada bloco vale 1 dia de serviço —
            agendar não muda o status da OS.
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Semana anterior"
            onClick={() => setWeekStart((value) => addDaysKey(value, -7))}
          >
            <ChevronLeft className="size-4" aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setWeekStart(weekStartKey(new Date()))}
          >
            Semana atual
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Próxima semana"
            onClick={() => setWeekStart((value) => addDaysKey(value, 7))}
          >
            <ChevronRight className="size-4" aria-hidden="true" />
          </Button>
        </div>
      </div>

      {!canEdit && (
        <p className="rounded-lg border border-[#DFE3D4] bg-[#F5F7EF] px-3 py-2 text-xs text-muted-foreground">
          Seu perfil visualiza a agenda apenas para leitura. Apenas o Líder Técnico e o Gestor
          distribuem as ordens.
        </p>
      )}

      {selectedId && (
        <div
          className="flex flex-wrap items-center gap-2 rounded-lg border border-[#4D7C0F]/30 bg-[#B9D232]/[0.12] px-3 py-2 text-sm"
          role="status"
        >
          <MousePointerClick className="size-4 text-[#4D7C0F]" aria-hidden="true" />
          <span>
            <strong>OS {selectedId}</strong> selecionada — toque na célula do técnico e do dia para
            agendar.
          </span>
          <Button type="button" size="sm" variant="ghost" onClick={clearSelection}>
            Cancelar
          </Button>
        </div>
      )}

      {selectedId && canEdit && (
        <p className="text-xs text-muted-foreground">
          <Route className="mr-1 inline size-3.5 text-[#4D7C0F]" aria-hidden="true" />
          A próxima célula que você tocar abre o planejamento de "Viagem regional" — confirme ali
          quais OS da mesma região entram na mesma viagem.
        </p>
      )}

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_320px]">
        {/* Quadro: linhas por técnico, colunas por dia */}
        <section aria-label="Quadro de agenda da equipe" className="min-w-0">
          <div className="overflow-x-auto overscroll-x-contain pb-2">
            <table className="w-full min-w-[640px] border-separate border-spacing-1">
              <caption className="sr-only">
                Linhas por técnico, colunas por dia da semana. Arraste ou toque em uma ordem
                pendente e escolha técnico e dia.
              </caption>
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="w-40 min-w-32 p-2 text-left text-xs font-semibold text-muted-foreground"
                  >
                    Técnico
                  </th>
                  {weekDays.map((day) => (
                    <th
                      key={day.dateKey}
                      scope="col"
                      className="p-2 text-left text-xs font-semibold text-muted-foreground"
                    >
                      <span className="block">{day.day}</span>
                      <span className="block text-[0.6875rem] font-normal">{day.label}</span>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {technicians.map((technician) => (
                  <tr key={technician.id}>
                    <th scope="row" className="w-40 min-w-32 p-2 text-left align-top">
                      <span className="block text-sm font-semibold text-foreground">
                        {technician.name}
                      </span>
                      <span className="block text-[0.6875rem] text-muted-foreground">
                        {technician.type}
                      </span>
                    </th>
                    {weekDays.map((day) => {
                      const cellOrders =
                        scheduledByCell.get(agendaBoardKey(technician.id, day.dateKey)) ?? []
                      const droppable = canEdit && !saving
                      return (
                        <td key={day.dateKey} className="align-top">
                          <div
                            role="group"
                            aria-label={`Agenda de ${technician.name} em ${day.label}`}
                            className={cn(
                              'relative flex min-h-20 flex-col gap-1 rounded-lg border border-dashed border-[#DFE3D4] bg-[#F8FAF3] p-1.5 transition-colors',
                              droppable && 'hover:border-[#B9D232]/60 hover:bg-[#B9D232]/[0.10]',
                              selectedId && droppable && 'ring-2 ring-[#4D7C0F]/40 ring-offset-1',
                              cellOrders.length === 0 && 'min-h-24',
                            )}
                            data-testid={`agenda-cell-${technician.id}-${day.dateKey}`}
                            {...(droppable
                              ? {
                                  onDragOver: (event: DragEvent<HTMLDivElement>) => {
                                    event.preventDefault()
                                    event.dataTransfer.dropEffect = 'move'
                                  },
                                  onDrop: (event: DragEvent<HTMLDivElement>) => {
                                    event.preventDefault()
                                    const droppedId = event.dataTransfer.getData('text/plain')
                                    if (droppedId) {
                                      setSelectedId(droppedId)
                                      openTripPlanner(technician.id, day.dateKey)
                                    }
                                  },
                                }
                              : {})}
                          >
                            {droppable && selectedId && (
                              <button
                                type="button"
                                className="absolute inset-0 z-10 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4D7C0F]"
                                aria-label={`Agendar OS ${selectedId} com ${technician.name} em ${day.label}`}
                                onClick={() => openTripPlanner(technician.id, day.dateKey)}
                              />
                            )}
                            {cellOrders.map((order) => (
                              <OrderBlock
                                key={order.id}
                                order={order}
                                onRemove={
                                  canEdit && !saving
                                    ? () => void removeFromBoard(order.id)
                                    : undefined
                                }
                              />
                            ))}
                          </div>
                        </td>
                      )
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            <Hand className="mr-1 inline size-3.5" aria-hidden="true" />
            No computador, arraste uma OS da fila até a célula. No celular, toque na OS pendente e
            depois na célula desejada.
          </p>
        </section>

        {/* Fila lateral: pendentes por vencimento de SLA */}
        <aside aria-label="Ordens de serviço pendentes de agendamento" className="min-w-0">
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-foreground">Pendentes de agendamento</h2>
            <Badge variant="secondary">{pending.length}</Badge>
          </div>
          {pending.length === 0 ? (
            <p className="rounded-lg border border-dashed border-[#DFE3D4] p-4 text-sm text-muted-foreground">
              Nenhuma ordem pendente de agendamento para o seu perfil.
            </p>
          ) : (
            <ul className="space-y-2">
              {pending.map((order) => (
                <li key={order.id}>
                  <button
                    type="button"
                    draggable={canEdit && !saving}
                    onDragStart={(event) => {
                      event.dataTransfer.setData('text/plain', order.id)
                      event.dataTransfer.effectAllowed = 'move'
                    }}
                    onClick={() => (canEdit ? setSelectedId(order.id) : undefined)}
                    disabled={saving}
                    aria-pressed={selectedId === order.id}
                    aria-label={`Selecionar OS ${order.id} de ${shortClient(order)}, prioridade ${priorityLabel(order.priority)}, prazo ${formatDate(order.deadline)}`}
                    className={cn(
                      'flex w-full flex-col gap-1.5 rounded-lg border bg-white p-3 text-left transition-colors',
                      'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4D7C0F] focus-visible:ring-offset-2',
                      selectedId === order.id
                        ? 'border-[#4D7C0F] ring-2 ring-[#4D7C0F]/30'
                        : 'border-[#DFE3D4] hover:bg-[#F5F7EF]',
                      canEdit ? 'cursor-grab active:cursor-grabbing' : 'cursor-default',
                    )}
                  >
                    <span className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                        <span
                          className={cn(
                            'size-2 shrink-0 rounded-full',
                            PRIORITY_DOT[order.priority],
                          )}
                          aria-hidden="true"
                        />
                        OS {order.id}
                      </span>
                      <SlaBadge
                        deadline={order.deadline}
                        openedAt={order.openedAt}
                        status={order.status}
                      />
                    </span>
                    <span className="text-xs text-muted-foreground">{shortClient(order)}</span>
                    <span className="flex items-center gap-1.5">
                      <Badge
                        variant="outline"
                        className={cn('text-[0.6875rem]', PRIORITY_BLOCK_STYLES[order.priority])}
                      >
                        {priorityLabel(order.priority)}
                      </Badge>
                      {canEdit && (
                        <span className="ml-auto text-[0.6875rem] text-muted-foreground">
                          {selectedId === order.id ? 'Toque na célula' : 'Arraste ou toque'}
                        </span>
                      )}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {canEdit && (
            <p className="mt-3 text-xs text-muted-foreground">
              <Plus className="mr-1 inline size-3.5" aria-hidden="true" />
              Ordenadas por vencimento: vencidas primeiro, depois a mais antiga.
            </p>
          )}
        </aside>
      </div>

      {scheduled.length === 0 && pending.length === 0 && (
        <p className="text-sm text-muted-foreground">
          Nenhuma ordem de serviço disponível para o seu perfil.{' '}
          <Link to="/ordens" className="underline">
            Ver ordens de serviço
          </Link>
        </p>
      )}

      {saving && (
        <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
          <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
          Gravando agendamento…
        </p>
      )}
      <span className="sr-only" aria-live="polite">
        {user ? `Agenda de ${user.name}` : ''}
      </span>

      {tripTarget && selectedId && canEdit && (
        <TripPlanningDialog
          open={Boolean(tripTarget)}
          onOpenChange={(next) => {
            if (!next) setTripTarget(null)
          }}
          orderId={selectedId}
          technicianId={tripTarget.technicianId}
          technicianName={
            technicians.find((item) => item.id === tripTarget.technicianId)?.name ??
            tripTarget.technicianId
          }
          date={tripTarget.date}
          onPlanned={async () => {
            await load()
            setSelectedId(null)
          }}
        />
      )}
    </div>
  )
}

function OrderBlock({ order, onRemove }: { order: BoardOrder; onRemove?: () => void }) {
  return (
    <div
      className={cn(
        'group relative rounded-md border px-2 py-1.5 text-xs',
        PRIORITY_BLOCK_STYLES[order.priority],
      )}
    >
      <span className="block truncate font-semibold">OS {order.id}</span>
      <span className="block truncate">{shortClient(order)}</span>
      {onRemove && (
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Desagendar OS ${order.id}`}
          className="absolute -right-1.5 -top-1.5 hidden size-5 items-center justify-center rounded-full border border-[#C62828]/40 bg-white text-[#B32222] shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#C62828] group-hover:flex"
        >
          <CalendarX2 className="size-3" aria-hidden="true" />
        </button>
      )}
    </div>
  )
}
