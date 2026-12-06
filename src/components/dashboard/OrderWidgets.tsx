import { useEffect, useState, type ReactNode } from 'react'
import {
  CalendarClock,
  ChevronRight,
  MapPin,
  MoreHorizontal,
  RefreshCw,
  UserRound,
} from 'lucide-react'

import {
  EmptyState,
  PriorityBadge,
  SlaBadge,
  SectionCard,
  StatusBadge,
  formatDate,
} from '@/components/dashboard/DashboardPrimitives'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import type { DashboardOrder } from '@/services/dashboardService'
import type { OrderStatus, Priority } from '@/services/orderService'
import { teamService, type Technician } from '@/services/teamService'

export interface DashboardActions {
  busyOrderId: string | null
  onUpdateStatus: (orderId: string, status: OrderStatus) => Promise<void>
  onReassign: (orderId: string, technicianId: string, technicianName: string) => Promise<void>
  onUpdatePriority: (orderId: string, priority: Priority) => Promise<void>
  onRegisterExecution: (orderId: string) => Promise<void>
  onApproveExecution: (orderId: string) => Promise<void>
  onMarkAlert: (alertId: string) => Promise<void>
}

export function nextStatus(order: DashboardOrder): OrderStatus | null {
  if (order.status === 'Aberta') return 'Agendada'
  if (order.status === 'Agendada') return 'A caminho'
  if (order.status === 'A caminho') return 'Em execução'
  if (order.status === 'Em execução') return 'Em conferência'
  if (order.status === 'Aguardando peça') return 'Agendada'
  if (order.status === 'Devolvida para correção') return 'Em execução'
  return null
}

export function nextStatusLabel(order: DashboardOrder): string {
  const status = nextStatus(order)
  if (status === 'Agendada')
    return order.status === 'Aguardando peça' ? 'Retomar agenda' : 'Agendar'
  if (status === 'A caminho') return 'Iniciar deslocamento'
  if (status === 'Em execução') return 'Iniciar execução'
  // Quem executa NÃO conclui: a execução registrada vai para conferência e a
  // conclusão é do Líder Técnico/Gestor após conferir os entregáveis.
  if (status === 'Em conferência') return 'Encerrar execução (enviar p/ conferência)'
  if (status === 'Devolvida para correção') return 'Reiniciar execução'
  return 'Sem ação'
}

export function OrderCard({ order, actions }: { order: DashboardOrder; actions?: ReactNode }) {
  return (
    <article className="rounded-xl border border-border bg-card p-4 shadow-[0_1px_2px_rgba(17,19,17,0.04)]">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="font-display text-xs font-bold uppercase tracking-[0.12em] text-[#4D7C0F]">
            {order.id}
          </p>
          <h3 className="mt-1 font-bold text-foreground">{order.clientName}</h3>
          <p className="mt-1 text-sm text-muted-foreground">{order.type}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {order.priority && <PriorityBadge priority={order.priority} />}
          <StatusBadge status={order.status} />
          {order.deadline && order.openedAt && (
            <SlaBadge deadline={order.deadline} openedAt={order.openedAt} status={order.status} />
          )}
        </div>
      </div>
      <div className="mt-4 grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
        {order.deadline && (
          <span className="flex items-center gap-2">
            <CalendarClock className="size-4 shrink-0" aria-hidden="true" />
            Prazo: {formatDate(order.deadline)}
          </span>
        )}
        {order.scheduledAt && !order.deadline && (
          <span className="flex items-center gap-2">
            <CalendarClock className="size-4 shrink-0" aria-hidden="true" />
            Data: {formatDate(order.scheduledAt)}
          </span>
        )}
        {order.technicianName && (
          <span className="flex items-center gap-2">
            <UserRound className="size-4 shrink-0" aria-hidden="true" />
            {order.technicianName}
          </span>
        )}
        {order.location && (
          <span className="flex items-start gap-2 sm:col-span-2">
            <MapPin className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
            {order.location}
          </span>
        )}
      </div>
      {order.validationPending && (
        <p className="mt-3 rounded-lg bg-[#E0A100]/10 px-3 py-2 text-xs font-semibold text-[#7A5800]">
          Aguardando validação do Líder Técnico
        </p>
      )}
      {actions && (
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border pt-3">
          {actions}
        </div>
      )}
    </article>
  )
}

export function ReassignDialog({
  order,
  onReassign,
  disabled,
}: {
  order: DashboardOrder
  onReassign: DashboardActions['onReassign']
  disabled?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [technicians, setTechnicians] = useState<Technician[]>([])
  const [selected, setSelected] = useState(order.technicianId ?? '')
  const [loading, setLoading] = useState(false)

  useEffect(() => {
    if (!open) return
    let active = true
    setLoading(true)
    teamService
      .listAvailable()
      .then((result) => {
        if (active) setTechnicians(result)
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open])

  async function submit() {
    const technician = technicians.find((item) => item.id === selected)
    if (!technician) return
    await onReassign(order.id, technician.id, technician.name)
    setOpen(false)
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button type="button" variant="outline" size="sm" disabled={disabled}>
          <RefreshCw className="mr-1.5 size-4" aria-hidden="true" />
          Reatribuir
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Reatribuir {order.id}</DialogTitle>
          <DialogDescription>
            Selecione um técnico disponível para assumir esta ordem.
          </DialogDescription>
        </DialogHeader>
        <div className="py-2">
          <Label htmlFor={`technician-${order.id}`}>Técnico responsável</Label>
          <Select value={selected} onValueChange={setSelected} disabled={loading}>
            <SelectTrigger id={`technician-${order.id}`} className="mt-2">
              <SelectValue placeholder={loading ? 'Carregando equipe…' : 'Selecione um técnico'} />
            </SelectTrigger>
            <SelectContent>
              {technicians.map((technician) => (
                <SelectItem key={technician.id} value={technician.id}>
                  {technician.name} · {technician.specialty}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => setOpen(false)}>
            Cancelar
          </Button>
          <Button type="button" onClick={() => void submit()} disabled={!selected || loading}>
            Confirmar reatribuição
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

export function PriorityMenu({
  order,
  onUpdatePriority,
  disabled,
}: {
  order: DashboardOrder
  onUpdatePriority: DashboardActions['onUpdatePriority']
  disabled?: boolean
}) {
  const priorities: Priority[] = ['Baixa', 'Média', 'Alta', 'Crítica']
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={disabled}
          aria-label={`Mudar prioridade de ${order.id}`}
        >
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Mudar prioridade</DropdownMenuLabel>
        <DropdownMenuSeparator />
        {priorities.map((priority) => (
          <DropdownMenuItem
            key={priority}
            disabled={priority === order.priority}
            onSelect={() => void onUpdatePriority(order.id, priority)}
          >
            {priority}
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function AttentionTable({
  orders,
  actions,
}: {
  orders: DashboardOrder[]
  actions: DashboardActions
}) {
  return (
    <SectionCard
      title="Ordens que exigem atenção"
      description="Prioridades críticas, prazos vencidos e materiais pendentes."
      contentClassName="px-0 pb-0"
    >
      {orders.length === 0 ? (
        <div className="px-6 pb-6">
          <EmptyState
            title="Nada pendente por aqui. Bom trabalho!"
            description="Nenhuma ordem exige intervenção neste momento."
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableCaption className="sr-only">Ordens de serviço que exigem atenção</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">OS / Cliente</TableHead>
                <TableHead scope="col">Tipo</TableHead>
                <TableHead scope="col">Técnico</TableHead>
                <TableHead scope="col">Prazo</TableHead>
                <TableHead scope="col">SLA</TableHead>
                <TableHead scope="col">Status</TableHead>
                <TableHead scope="col" className="text-right">
                  Ações
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {orders.map((order) => (
                <TableRow key={order.id}>
                  <TableCell>
                    <strong className="font-display block text-xs text-[#4D7C0F]">
                      {order.id}
                    </strong>
                    <span className="font-medium">{order.clientName}</span>
                  </TableCell>
                  <TableCell className="min-w-48 text-sm text-muted-foreground">
                    {order.type}
                  </TableCell>
                  <TableCell className="min-w-36 text-sm">{order.technicianName}</TableCell>
                  <TableCell className="whitespace-nowrap text-sm">
                    {formatDate(order.deadline)}
                  </TableCell>
                  <TableCell>
                    {order.deadline && order.openedAt ? (
                      <SlaBadge
                        deadline={order.deadline}
                        openedAt={order.openedAt}
                        status={order.status}
                      />
                    ) : (
                      <span className="text-xs text-muted-foreground">—</span>
                    )}
                  </TableCell>
                  <TableCell>
                    <StatusBadge status={order.status} />
                  </TableCell>
                  <TableCell>
                    <div className="flex justify-end gap-1">
                      <ReassignDialog
                        order={order}
                        onReassign={actions.onReassign}
                        disabled={actions.busyOrderId === order.id}
                      />
                      <PriorityMenu
                        order={order}
                        onUpdatePriority={actions.onUpdatePriority}
                        disabled={actions.busyOrderId === order.id}
                      />
                    </div>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </SectionCard>
  )
}

export function QueueList({
  orders,
  actions,
}: {
  orders: DashboardOrder[]
  actions: DashboardActions
}) {
  if (orders.length === 0)
    return <EmptyState title="Fila em dia" description="Nada pendente por aqui. Bom trabalho!" />
  return (
    <div className="space-y-3">
      {orders.map((order) => {
        const status = nextStatus(order)
        const busy = actions.busyOrderId === order.id
        return (
          <OrderCard
            key={order.id}
            order={order}
            actions={
              <>
                {status && (
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void actions.onUpdateStatus(order.id, status)}
                    disabled={busy}
                  >
                    {nextStatusLabel(order)}
                    <ChevronRight className="ml-1 size-4" aria-hidden="true" />
                  </Button>
                )}
                <ReassignDialog order={order} onReassign={actions.onReassign} disabled={busy} />
              </>
            }
          />
        )
      })}
    </div>
  )
}
