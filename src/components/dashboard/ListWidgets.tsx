import {
  BellRing,
  Check,
  CircleAlert,
  Clock3,
  FilePlus2,
  MapPin,
  ShieldAlert,
  UserRound,
} from 'lucide-react'

import {
  EmptyState,
  SectionCard,
  StatusBadge,
  formatCurrency,
  formatDateTime,
} from '@/components/dashboard/DashboardPrimitives'
import { Button } from '@/components/ui/button'
import {
  Table,
  TableBody,
  TableCaption,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { cn } from '@/lib/utils'
import type { ActivityItem, DashboardScheduleItem, ProposalView } from '@/services/dashboardService'
import type { OperationalAlert } from '@/services/alertService'

export function OperationalAlerts({
  alerts,
  onMarkRead,
}: {
  alerts: OperationalAlert[]
  onMarkRead: (id: string) => Promise<void>
}) {
  const severity = {
    info: { icon: CircleAlert, className: 'bg-[#6B6B6B]/10 text-[#4F4F4F]' },
    warning: { icon: BellRing, className: 'bg-[#E0A100]/15 text-[#7A5800]' },
    danger: { icon: ShieldAlert, className: 'bg-[#C62828]/10 text-[#B32222]' },
  }
  return (
    <SectionCard title="Alertas Operacionais" description="Ocorrências que pedem acompanhamento.">
      {alerts.length === 0 ? (
        <EmptyState
          title="Operação sem alertas"
          description="Tudo em dia por aqui. Bom trabalho!"
        />
      ) : (
        <ul className="space-y-3" role="list">
          {alerts.map((alert) => {
            const Icon = severity[alert.severity].icon
            return (
              <li
                key={alert.id}
                className="flex gap-3 rounded-xl border border-border bg-muted/25 p-3"
              >
                <span
                  className={cn(
                    'flex size-9 shrink-0 items-center justify-center rounded-lg',
                    severity[alert.severity].className,
                  )}
                >
                  <Icon className="size-4" aria-hidden="true" />
                </span>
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
                  onClick={() => void onMarkRead(alert.id)}
                >
                  <Check className="size-4" aria-hidden="true" />
                </Button>
              </li>
            )
          })}
        </ul>
      )}
    </SectionCard>
  )
}

export function ActivityFeed({ activities }: { activities: ActivityItem[] }) {
  return (
    <SectionCard
      title="Atividade Recente"
      description="Últimas movimentações registradas nas ordens."
    >
      {activities.length === 0 ? (
        <EmptyState
          title="Sem atividade recente"
          description="As alterações nas ordens aparecerão aqui."
        />
      ) : (
        <ol className="relative ml-2 border-l border-border pl-5" role="list">
          {activities.map((activity) => (
            <li key={activity.id} className="relative pb-5 last:pb-0">
              <span
                className="absolute -left-[1.56rem] top-1.5 size-2 rounded-full bg-primary ring-4 ring-card"
                aria-hidden="true"
              />
              <p className="text-sm leading-relaxed text-foreground">
                <strong>{activity.orderId}</strong> {activity.event}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {activity.author} · {formatDateTime(activity.date)}
              </p>
            </li>
          ))}
        </ol>
      )}
    </SectionCard>
  )
}

export function AgendaTimeline({
  items,
  title = 'Agenda do Dia',
  description = 'Atendimentos organizados por técnico e turno.',
}: {
  items: DashboardScheduleItem[]
  title?: string
  description?: string
}) {
  const grouped = items.reduce<Record<string, DashboardScheduleItem[]>>((result, item) => {
    const key = `${item.technicianName} · ${item.shift}`
    result[key] = [...(result[key] ?? []), item]
    return result
  }, {})

  return (
    <SectionCard title={title} description={description}>
      {items.length === 0 ? (
        <EmptyState title="Agenda livre" description="Nada pendente por aqui. Bom trabalho!" />
      ) : (
        <div className="space-y-5">
          {Object.entries(grouped).map(([group, entries]) => (
            <div key={group}>
              <h3 className="mb-2 flex items-center gap-2 text-xs font-bold uppercase tracking-[0.1em] text-muted-foreground">
                <UserRound className="size-4" aria-hidden="true" />
                {group}
              </h3>
              <ul className="space-y-2" role="list">
                {entries.map((item) => (
                  <li
                    key={item.id}
                    className="grid gap-2 rounded-xl border border-border bg-muted/25 p-3 sm:grid-cols-[4rem_1fr]"
                  >
                    <div className="flex items-center gap-1.5 text-sm font-bold text-[#4D7C0F]">
                      <Clock3 className="size-4" aria-hidden="true" />
                      {item.startTime}
                    </div>
                    <div>
                      <p className="text-sm font-semibold text-foreground">{item.clientName}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        {item.serviceType} · {item.orderId}
                      </p>
                      <p className="mt-1 flex items-start gap-1.5 text-xs text-muted-foreground">
                        <MapPin className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                        {item.location}
                      </p>
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </SectionCard>
  )
}

export function ProposalTable({
  proposals,
  onOpenOrder,
  busyProposalId,
}: {
  proposals: ProposalView[]
  onOpenOrder?: (proposalId: string) => void
  busyProposalId?: string | null
}) {
  const canOpenOrder = Boolean(onOpenOrder)
  return (
    <SectionCard
      title="Propostas em Andamento"
      description="Oportunidades abertas, valor e probabilidade de fechamento."
      contentClassName="px-0 pb-0"
    >
      {proposals.length === 0 ? (
        <div className="px-6 pb-6">
          <EmptyState
            title="Nenhuma proposta em andamento"
            description="Novas oportunidades aparecerão aqui."
          />
        </div>
      ) : (
        <div className="overflow-x-auto">
          <Table>
            <TableCaption className="sr-only">Propostas comerciais em andamento</TableCaption>
            <TableHeader>
              <TableRow>
                <TableHead scope="col">Cliente / Proposta</TableHead>
                <TableHead scope="col">Valor</TableHead>
                <TableHead scope="col">Estágio</TableHead>
                <TableHead scope="col">Probabilidade</TableHead>
                <TableHead scope="col">Responsável</TableHead>
                {canOpenOrder && (
                  <TableHead scope="col" className="text-right">
                    <span className="sr-only">Ações</span>
                  </TableHead>
                )}
              </TableRow>
            </TableHeader>
            <TableBody>
              {proposals.map((proposal) => (
                <TableRow key={proposal.id}>
                  <TableCell className="min-w-64">
                    <strong className="block">{proposal.clientName}</strong>
                    <span className="text-xs text-muted-foreground">{proposal.title}</span>
                  </TableCell>
                  <TableCell className="whitespace-nowrap font-semibold">
                    {formatCurrency(proposal.value)}
                  </TableCell>
                  <TableCell>
                    <span className="inline-flex rounded-full border border-[#B9D232]/40 bg-[#B9D232]/[0.18] px-2.5 py-1 font-display text-xs font-semibold text-[#111311]">
                      {proposal.stage}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="flex min-w-32 items-center gap-2">
                      <div className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
                        <div
                          className="h-full rounded-full bg-primary"
                          style={{ width: `${proposal.probability}%` }}
                        />
                      </div>
                      <span className="text-xs font-semibold">{proposal.probability}%</span>
                    </div>
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-sm">{proposal.owner}</TableCell>
                  {canOpenOrder && (
                    <TableCell className="text-right">
                      {proposal.hasOpenedOrder ? (
                        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#4D7C0F]">
                          <Check className="size-4" aria-hidden="true" />
                          OS aberta
                        </span>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          onClick={() => onOpenOrder?.(proposal.id)}
                          disabled={busyProposalId === proposal.id}
                        >
                          <FilePlus2 className="mr-1.5 size-4" aria-hidden="true" />
                          Proposta aceita
                        </Button>
                      )}
                    </TableCell>
                  )}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </SectionCard>
  )
}

export function CompactStatus({ status }: { status: Parameters<typeof StatusBadge>[0]['status'] }) {
  return <StatusBadge status={status} />
}
