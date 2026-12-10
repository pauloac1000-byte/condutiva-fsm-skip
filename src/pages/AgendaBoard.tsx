import { useCallback, useEffect, useMemo, useState } from 'react'

import {
  AGENDA_BLOCK_DAYS,
  WEEK_DAYS,
  type BoardOrder,
  type BoardTechnician,
  addDaysKey,
  agendaBoardKey,
  agendaBoardKeyForOrder,
  agendaService,
  canEditAgenda,
  dayLabel,
  weekStartKey,
} from '@/services/agendaService'
import { currentAccessContext } from '@/services/accessControl'
import { priorityLabel } from '@/services/domainTypes'
import type { Priority } from '@/services/domainTypes'
import { todayKey } from '@/services/serviceUtils'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import {
  CalendarDays,
  CalendarPlus,
  ChevronLeft,
  ChevronRight,
  Loader2,
  RotateCcw,
  Users,
} from 'lucide-react'

/** Cores de prioridade do bloco (borda esquerda do cartão da OS). */
const PRIORITY_STYLES: Record<Priority, string> = {
  Crítica: 'border-l-red-600',
  Alta: 'border-l-orange-500',
  Média: 'border-l-amber-400',
  Baixa: 'border-l-emerald-500',
}

const PRIORITY_BADGE: Record<Priority, 'destructive' | 'default' | 'secondary' | 'outline'> = {
  Crítica: 'destructive',
  Alta: 'default',
  Média: 'secondary',
  Baixa: 'outline',
}

interface CellTarget {
  technicianId: string
  date: string
}

export default function AgendaBoard() {
  const { toast } = useToast()
  const [loading, setLoading] = useState(true)
  const [orders, setOrders] = useState<BoardOrder[]>([])
  const [technicians, setTechnicians] = useState<BoardTechnician[]>([])
  const [weekStart, setWeekStart] = useState(() => weekStartKey(new Date()))
  const [canEdit, setCanEdit] = useState(false)
  const [draggedOrderId, setDraggedOrderId] = useState<string | null>(null)
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null)
  const [pendingCell, setPendingCell] = useState<CellTarget | null>(null)
  const [assignTechnicianId, setAssignTechnicianId] = useState('')
  const [saving, setSaving] = useState(false)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const [board, context] = await Promise.all([
        agendaService.board(),
        Promise.resolve(currentAccessContext()),
      ])
      setOrders(board.orders)
      setTechnicians(board.technicians)
      setCanEdit(canEditAgenda(context))
    } catch {
      toast({
        title: 'Não foi possível carregar a agenda',
        description: 'Tente recarregar a página.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    document.title = 'Agenda | Condutiva FSM'
  }, [])

  useEffect(() => {
    void loadData()
  }, [loadData])

  /** Os 6 dias exibidos (segunda a sábado) a partir do domingo da semana. */
  const days = useMemo(() => {
    // weekStartKey devolve o domingo; a primeira coluna é a segunda-feira.
    const monday = addDaysKey(weekStart, 1)
    return Array.from({ length: WEEK_DAYS.length }, (_, index) => addDaysKey(monday, index))
  }, [weekStart])

  const scheduledById = useMemo(() => {
    const map = new Map<string, BoardOrder>()
    for (const order of orders) {
      if (order.scheduledAt) map.set(agendaBoardKeyForOrder(order), order)
    }
    return map
  }, [orders])

  const pendingOrders = useMemo(() => orders.filter((order) => !order.scheduledAt), [orders])

  const scheduledOrders = useMemo(() => orders.filter((order) => order.scheduledAt), [orders])

  const weekRangeLabel = useMemo(() => {
    const first = days[0]
    const last = days[days.length - 1]
    return `${dayLabel(first)} — ${dayLabel(last)}`
  }, [days])

  const orderByKey = useCallback(
    (technicianId: string, date: string): BoardOrder | undefined =>
      scheduledById.get(agendaBoardKey(technicianId, date)),
    [scheduledById],
  )

  const handleSchedule = useCallback(
    async (orderId: string, technicianId: string, date: string) => {
      const order = orders.find((item) => item.id === orderId)
      const technician = technicians.find((item) => item.id === technicianId)
      if (!order || !technician) return
      setSaving(true)
      try {
        await agendaService.schedule(orderId, technicianId, technician.name, date)
        await loadData()
        toast({
          title: 'OS agendada',
          description: `OS ${orderId} agendada para ${dayLabel(date)} com ${technician.name}.`,
        })
      } catch (error) {
        toast({
          title: 'Não foi possível agendar a OS',
          description: error instanceof Error ? error.message : 'Tente novamente.',
          variant: 'destructive',
        })
      } finally {
        setSaving(false)
      }
    },
    [loadData, orders, technicians, toast],
  )

  const handleUnschedule = useCallback(
    async (orderId: string) => {
      setSaving(true)
      try {
        await agendaService.unschedule(orderId)
        await loadData()
        toast({ title: 'Agendamento removido', description: `OS ${orderId} voltou para a fila.` })
      } catch (error) {
        toast({
          title: 'Não foi possível remover o agendamento',
          description: error instanceof Error ? error.message : 'Tente novamente.',
          variant: 'destructive',
        })
      } finally {
        setSaving(false)
      }
    },
    [loadData, toast],
  )

  const onDropInCell = useCallback(
    (technicianId: string, date: string) => {
      const orderId = draggedOrderId ?? selectedOrderId
      setDraggedOrderId(null)
      if (!orderId || !canEdit) return
      const order = orders.find((item) => item.id === orderId)
      if (!order) return
      if (!order.technicianId || order.technicianId !== technicianId) {
        // Sem técnico definido (ou técnico diferente do alvo): confirma antes.
        setPendingCell({ technicianId, date })
        setAssignTechnicianId(order.technicianId || technicianId)
        return
      }
      void handleSchedule(orderId, technicianId, date)
    },
    [canEdit, draggedOrderId, handleSchedule, orders, selectedOrderId],
  )

  const confirmAssign = useCallback(async () => {
    if (!pendingCell || !assignTechnicianId) return
    const technician = technicians.find((item) => item.id === assignTechnicianId)
    if (!technician) return
    setPendingCell(null)
    await handleSchedule(
      (draggedOrderId ?? selectedOrderId) as string,
      assignTechnicianId,
      pendingCell.date,
    )
    setSelectedOrderId(null)
    setDraggedOrderId(null)
  }, [
    assignTechnicianId,
    draggedOrderId,
    handleSchedule,
    pendingCell,
    selectedOrderId,
    technicians,
  ])

  const onDropInQueue = useCallback(() => {
    const orderId = draggedOrderId ?? selectedOrderId
    setDraggedOrderId(null)
    if (!orderId || !canEdit) return
    const order = orders.find((item) => item.id === orderId)
    if (order?.scheduledAt) void handleUnschedule(orderId)
    setSelectedOrderId(null)
  }, [canEdit, draggedOrderId, handleUnschedule, orders, selectedOrderId])

  const toggleSelected = useCallback(
    (orderId: string) => {
      if (!canEdit) return
      setSelectedOrderId((current) => (current === orderId ? null : orderId))
    },
    [canEdit],
  )

  if (loading) {
    return (
      <div className="flex min-h-[50dvh] items-center justify-center" role="status">
        <span className="sr-only">Carregando a agenda…</span>
        <Loader2 className="size-8 animate-spin text-[#6B8E23]" aria-hidden="true" />
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Agenda da equipe</h1>
          <p className="text-sm text-muted-foreground">
            Distribua as ordens de serviço entre os técnicos da semana
            {canEdit ? '' : ' — apenas o Líder Técnico ou o Gestor distribui'}.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Semana anterior"
            onClick={() => setWeekStart((current) => addDaysKey(current, -7))}
          >
            <ChevronLeft aria-hidden="true" />
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => setWeekStart(weekStartKey(new Date()))}
          >
            <CalendarDays className="mr-2 size-4" aria-hidden="true" />
            Semana atual
          </Button>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="Próxima semana"
            onClick={() => setWeekStart((current) => addDaysKey(current, 7))}
          >
            <ChevronRight aria-hidden="true" />
          </Button>
        </div>
      </div>

      <p className="text-sm font-medium text-muted-foreground">{weekRangeLabel}</p>

      {canEdit && (
        <p className="rounded-md border border-border bg-muted/40 px-3 py-2 text-sm text-muted-foreground">
          Arraste um cartão até a célula do técnico e do dia — ou clique em um cartão e depois na
          célula. Arraste de volta para a fila para remover o agendamento.
        </p>
      )}

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_320px]">
        {/* Quadro: técnicos (linhas) × dias (colunas) */}
        <Card>
          <CardHeader className="pb-2">
            <CardTitle>
              <h2 className="text-base font-semibold">Quadro da semana</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="overflow-x-auto">
            <table className="w-full min-w-[720px] border-separate border-spacing-1">
              <caption className="sr-only">
                Ordens de serviço agendadas por técnico e por dia da semana
              </caption>
              <thead>
                <tr>
                  <th
                    scope="col"
                    className="w-44 text-left text-sm font-medium text-muted-foreground"
                  >
                    <Users className="mr-1 inline size-4" aria-hidden="true" /> Técnico
                  </th>
                  {days.map((day, index) => (
                    <th
                      key={day}
                      scope="col"
                      className={cn(
                        'text-center text-sm font-medium text-muted-foreground',
                        day === todayKey() && 'text-[#4C631B]',
                      )}
                    >
                      {WEEK_DAYS[index]} {dayLabel(day)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {technicians.map((technician) => (
                  <tr key={technician.id}>
                    <th scope="row" className="text-left align-top" aria-label={technician.name}>
                      <div className="py-2">
                        <span className="block text-sm font-medium text-foreground">
                          {technician.name}
                        </span>
                        <Badge variant="outline" className="mt-1">
                          {technician.type}
                        </Badge>
                      </div>
                    </th>
                    {days.map((day) => {
                      const cellOrder = orderByKey(technician.id, day)
                      const isTarget = canEdit && (!cellOrder || cellOrder.id !== draggedOrderId)
                      return (
                        <td key={day} className="align-top">
                          <div
                            className={cn(
                              'min-h-24 rounded-md border border-dashed border-border p-1',
                              isTarget &&
                                'transition-colors hover:border-[#6B8E23] hover:bg-muted/50',
                              isTarget &&
                                (draggedOrderId || selectedOrderId) &&
                                'border-solid border-[#B9D232] bg-[#F5F7EF]',
                            )}
                            onDragOver={(event) => {
                              if (canEdit) event.preventDefault()
                            }}
                            onDrop={(event) => {
                              event.preventDefault()
                              onDropInCell(technician.id, day)
                            }}
                          >
                            {cellOrder && (
                              <OrderBlock
                                order={cellOrder}
                                selected={selectedOrderId === cellOrder.id}
                                draggable={canEdit}
                                saving={saving}
                                onSelect={() => toggleSelected(cellOrder.id)}
                                onDragStart={() => setDraggedOrderId(cellOrder.id)}
                                onDragEnd={() => setDraggedOrderId(null)}
                                onUnschedule={() => void handleUnschedule(cellOrder.id)}
                              />
                            )}
                          </div>
                        </td>
                      )
                    })}
                  </tr>
                ))}
                {technicians.length === 0 && (
                  <tr>
                    <td
                      colSpan={days.length + 1}
                      className="py-8 text-center text-sm text-muted-foreground"
                    >
                      Nenhum técnico ativo na equipe.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>

        {/* Fila de pendentes */}
        <Card
          className={cn(
            'h-fit',
            canEdit && (draggedOrderId || selectedOrderId) && 'border-dashed border-[#B9D232]',
          )}
          onDragOver={(event) => {
            if (canEdit) event.preventDefault()
          }}
          onDrop={(event) => {
            event.preventDefault()
            onDropInQueue()
          }}
        >
          <CardHeader className="pb-2">
            <CardTitle>
              <h2 className="text-base font-semibold">
                Pendentes de agendamento
                <span className="ml-2 text-sm font-normal text-muted-foreground">
                  {pendingOrders.length}
                </span>
              </h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {pendingOrders.length === 0 && (
              <p className="py-4 text-center text-sm text-muted-foreground">
                Nenhuma OS pendente de agendamento.
              </p>
            )}
            {pendingOrders.map((order) => (
              <OrderBlock
                key={order.id}
                order={order}
                selected={selectedOrderId === order.id}
                draggable={canEdit}
                saving={saving}
                onSelect={() => toggleSelected(order.id)}
                onDragStart={() => setDraggedOrderId(order.id)}
                onDragEnd={() => setDraggedOrderId(null)}
              />
            ))}
          </CardContent>
        </Card>
      </div>

      {/* Confirmação de técnico ao soltar um cartão em outra linha */}
      <Dialog open={pendingCell !== null} onOpenChange={(open) => !open && setPendingCell(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Confirmar técnico</DialogTitle>
            <DialogDescription>
              Escolha o técnico responsável pela OS {draggedOrderId ?? selectedOrderId} em{' '}
              {pendingCell ? dayLabel(pendingCell.date) : ''}.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="agenda-tecnico">Técnico</Label>
            <Select value={assignTechnicianId} onValueChange={setAssignTechnicianId}>
              <SelectTrigger id="agenda-tecnico">
                <SelectValue placeholder="Selecione o técnico" />
              </SelectTrigger>
              <SelectContent>
                {technicians.map((technician) => (
                  <SelectItem key={technician.id} value={technician.id}>
                    {technician.name} ({technician.type})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setPendingCell(null)}>
              Cancelar
            </Button>
            <Button type="button" onClick={() => void confirmAssign()}>
              <CalendarPlus className="mr-2 size-4" aria-hidden="true" />
              Agendar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

interface OrderBlockProps {
  order: BoardOrder
  selected: boolean
  draggable: boolean
  saving: boolean
  onSelect: () => void
  onDragStart: () => void
  onDragEnd: () => void
  onUnschedule?: () => void
}

/** Cartão da OS no quadro (célula) ou na fila lateral. */
function OrderBlock({
  order,
  selected,
  draggable,
  saving,
  onSelect,
  onDragStart,
  onDragEnd,
  onUnschedule,
}: OrderBlockProps) {
  const priority: Priority = order.priority
  return (
    <button
      type="button"
      aria-pressed={selected}
      aria-label={`OS ${order.id}, prioridade ${priorityLabel(priority)}, status ${order.status}${onUnschedule ? ', agendada' : ''}`}
      disabled={!draggable}
      draggable={draggable}
      onDragStart={(event) => {
        event.dataTransfer.setData('text/plain', order.id)
        event.dataTransfer.effectAllowed = 'move'
        onDragStart()
      }}
      onDragEnd={onDragEnd}
      onClick={onSelect}
      className={cn(
        'rounded-md border border-l-4 border-border bg-background p-2 shadow-sm',
        PRIORITY_STYLES[priority] ?? 'border-l-border',
        draggable && 'cursor-pointer transition-shadow hover:shadow',
        draggable &&
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        selected && 'ring-2 ring-ring ring-offset-2',
        saving && 'opacity-70',
      )}
    >
      <div className="flex items-start justify-between gap-1">
        <span className="text-xs font-semibold text-foreground">OS {order.id}</span>
        <Badge
          variant={PRIORITY_BADGE[priority] ?? 'secondary'}
          className="px-1.5 py-0 text-[10px]"
        >
          {priorityLabel(priority)}
        </Badge>
      </div>
      <span className="mt-0.5 block truncate text-xs text-muted-foreground">
        {order.clientName ?? 'Cliente não informado'}
        {order.plantName ? ` · ${order.plantName}` : ''}
      </span>
      <div className="mt-1 flex items-center justify-between gap-1">
        <span className="text-[11px] text-muted-foreground">{order.status}</span>
        {onUnschedule && (
          <button
            type="button"
            aria-label={`Remover o agendamento da OS ${order.id}`}
            className="rounded p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
            onClick={(event) => {
              event.stopPropagation()
              onUnschedule()
            }}
          >
            <RotateCcw className="size-3.5" aria-hidden="true" />
          </button>
        )}
      </div>
    </button>
  )
}

/** Bloco padrão da grade: cada célula representa {AGENDA_BLOCK_DAYS} dia(s). */
export const AGENDA_BLOCK_LABEL = `${AGENDA_BLOCK_DAYS} dia por bloco`
