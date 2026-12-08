import { useEffect, useState } from 'react'
import { Loader2, MapPin, Route, Tent, Wallet } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { useToast } from '@/hooks/use-toast'
import { formatCurrency, formatDate, SlaBadge } from '@/components/dashboard/DashboardPrimitives'
import { cn } from '@/lib/utils'
import { priorityLabel } from '@/data/exampleData'
import type { Priority } from '@/data/exampleData'
import {
  planTrip,
  tripPlanningService,
  type TripCandidate,
  type TripPlan,
} from '@/services/tripPlanning'

const PRIORITY_DOT: Record<Priority, string> = {
  Baixa: 'bg-[#6B6B6B]',
  Média: 'bg-[#111311]',
  Alta: 'bg-[#E0A100]',
  Crítica: 'bg-[#C62828]',
}

interface TripPlanningDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** OS principal (a que disparou o planejamento). */
  orderId: string
  /** Técnico/dia já escolhidos na célula do quadro (toque ou arraste). */
  technicianId: string
  technicianName: string
  date: string
  /** Chamado após o "Agendar viagem" concluir (recarrega o quadro). */
  onPlanned: () => Promise<void> | void
}

export function TripPlanningDialog({
  open,
  onOpenChange,
  orderId,
  technicianId,
  technicianName,
  date,
  onPlanned,
}: TripPlanningDialogProps) {
  const { toast } = useToast()
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [candidates, setCandidates] = useState<TripCandidate[]>([])
  const [selected, setSelected] = useState<string[]>([])
  const [plan, setPlan] = useState<TripPlan | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)

  // Carrega as OS candidatas da região quando o diálogo abre para a OS.
  useEffect(() => {
    if (!open || !orderId) return
    let active = true
    setLoading(true)
    setLoadError(null)
    setSelected([])
    setPlan(null)
    tripPlanningService
      .regionalCandidates(orderId)
      .then((list) => {
        if (active) setCandidates(list)
      })
      .catch((error: unknown) => {
        if (active) {
          setLoadError(
            error instanceof Error ? error.message : 'Não foi possível carregar a viagem regional.',
          )
        }
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [open, orderId])

  // Recalcula roteiro e custos ao marcar/desmarcar OS na viagem (offline, imediato).
  useEffect(() => {
    if (!open || loading || loadError) return
    try {
      setPlan(planTrip({ orderId, includedOrderIds: selected, technicianId }))
    } catch (planError) {
      setLoadError(
        planError instanceof Error ? planError.message : 'Não foi possível calcular a viagem.',
      )
    }
  }, [selected, open, orderId, technicianId, loading, loadError])

  function toggleCandidate(id: string, checked: boolean) {
    setSelected((current) => (checked ? [...current, id] : current.filter((item) => item !== id)))
  }

  async function scheduleTrip() {
    if (saving || !plan) return
    setSaving(true)
    try {
      const result = await tripPlanningService.scheduleTrip({
        orderId,
        includedOrderIds: selected,
        technicianId,
        technicianName,
        date,
      })
      await onPlanned()
      onOpenChange(false)
      toast({
        title: `Viagem regional agendada · ${result.scheduledCount} OS`,
        description: `${technicianName} · ${formatDate(date)} · ${plan.visits
          .map((visit) => visit.orderId)
          .join(', ')} · ~${plan.totalKm} km, ${plan.totalHours} h, ${
          plan.dailyRates
        } ${plan.dailyRates === 1 ? 'diária' : 'diárias'}. Status das OS inalterado.`,
      })
    } catch (scheduleError) {
      toast({
        title: 'Não foi possível agendar a viagem',
        description:
          scheduleError instanceof Error ? scheduleError.message : 'Tente novamente em instantes.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Viagem regional · OS {orderId}</DialogTitle>
          <DialogDescription>
            Agrupe OS abertas da mesma região nesta viagem. Você escolhe quais entram — nada é
            incluído automaticamente e o status de nenhuma OS muda.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground" role="status">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Planejando a viagem regional…
          </p>
        ) : loadError ? (
          <p
            role="alert"
            className="rounded-lg border border-[#C62828]/40 bg-[#C62828]/[0.08] p-3 text-sm text-[#B32222]"
          >
            {loadError}
          </p>
        ) : (
          <div className="space-y-5">
            <p className="rounded-lg border border-[#DFE3D4] bg-[#F5F7EF] px-3 py-2 text-xs text-muted-foreground">
              <MapPin className="mr-1 inline size-3.5" aria-hidden="true" />
              Técnico {technicianName} ({plan?.baseCity ?? '—'}) · {formatDate(date)}
            </p>

            {/* (a) OS da mesma região que podem entrar na viagem */}
            <section aria-labelledby="trip-candidates-heading" className="space-y-2">
              <h3 id="trip-candidates-heading" className="text-sm font-semibold text-foreground">
                OS da mesma região que podem entrar ({candidates.length})
              </h3>
              {candidates.length === 0 ? (
                <p className="rounded-lg border border-dashed border-[#DFE3D4] p-3 text-sm text-muted-foreground">
                  Nenhuma outra OS aberta ou preventiva nesta região — a viagem segue só com a OS
                  principal.
                </p>
              ) : (
                <ul role="list" className="space-y-2">
                  {candidates.map((candidate) => {
                    const checked = selected.includes(candidate.orderId)
                    return (
                      <li
                        key={candidate.orderId}
                        className={cn(
                          'rounded-lg border bg-white p-3 transition-colors',
                          checked
                            ? 'border-[#4D7C0F] ring-1 ring-[#4D7C0F]/30'
                            : 'border-[#DFE3D4]',
                        )}
                      >
                        <div className="flex items-start gap-3">
                          <Checkbox
                            id={`trip-${candidate.orderId}`}
                            checked={checked}
                            onCheckedChange={(value) =>
                              toggleCandidate(candidate.orderId, value === true)
                            }
                            className="mt-0.5"
                          />
                          <div className="min-w-0 flex-1">
                            <Label
                              htmlFor={`trip-${candidate.orderId}`}
                              className="block cursor-pointer text-sm font-semibold text-foreground"
                            >
                              {candidate.clientName} ·{' '}
                              {candidate.plantName || 'Planta não informada'}
                            </Label>
                            <p className="mt-0.5 text-xs text-muted-foreground">
                              OS {candidate.orderId} · {candidate.city}/{candidate.uf}
                            </p>
                            <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                              <Badge
                                variant="outline"
                                className="text-[0.6875rem] text-muted-foreground"
                              >
                                {candidate.status}
                              </Badge>
                              <Badge
                                variant="outline"
                                className="text-[0.6875rem] text-muted-foreground"
                              >
                                <span
                                  className={cn(
                                    'mr-1 size-2 rounded-full',
                                    PRIORITY_DOT[candidate.priority],
                                  )}
                                  aria-hidden="true"
                                />
                                {priorityLabel(candidate.priority)}
                              </Badge>
                              <SlaBadge
                                deadline={candidate.deadline}
                                openedAt={candidate.openedAt}
                                status={candidate.status}
                              />
                              <span className="text-[0.6875rem] text-muted-foreground">
                                Prazo {formatDate(candidate.deadline)}
                              </span>
                            </div>
                          </div>
                        </div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>

            {/* (b) Roteiro da viagem, pela menor distância */}
            {plan && (
              <section aria-labelledby="trip-route-heading" className="space-y-2">
                <h3
                  id="trip-route-heading"
                  className="flex items-center gap-1.5 text-sm font-semibold text-foreground"
                >
                  <Route className="size-4 text-[#4D7C0F]" aria-hidden="true" />
                  Roteiro pela menor distância
                </h3>
                <RouteSummary plan={plan} />
              </section>
            )}

            {/* (c) Comparação de custo: técnico interno vs parceiro local */}
            {plan && (
              <section aria-labelledby="trip-cost-heading" className="space-y-2">
                <h3
                  id="trip-cost-heading"
                  className="flex items-center gap-1.5 text-sm font-semibold text-foreground"
                >
                  <Wallet className="size-4 text-[#4D7C0F]" aria-hidden="true" />
                  Custo da viagem: interno vs. parceiro local
                </h3>
                <div className="grid gap-2 sm:grid-cols-2">
                  <CostCard option={plan.internalCost} cheapest={plan.cheaper === 'interno'} />
                  <CostCard option={plan.partnerCost} cheapest={plan.cheaper === 'parceiro'} />
                </div>
                <p className="text-xs text-muted-foreground">
                  Estimativa offline: o interno sai da base dele (km de estrada + diárias); o
                  parceiro local atende sem deslocamento longo (taxa fixa por atendimento).
                </p>
              </section>
            )}
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0">
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button
            type="button"
            className="bg-[#B9D232] text-[#1A2B0A] hover:bg-[#A8C11F]"
            onClick={() => void scheduleTrip()}
            disabled={saving || loading || !plan}
          >
            {saving ? (
              <>
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Agendando viagem…
              </>
            ) : (
              `Agendar viagem${selected.length > 0 ? ` (${selected.length + 1} OS)` : ''}`
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Roteiro ordenado (base → visitas → volta) com trechos, totais e diárias. */
function RouteSummary({ plan }: { plan: TripPlan }) {
  const stops = [
    {
      key: 'base',
      title: `Base: ${plan.technicianName} — ${plan.baseCity}`,
      detail: 'Saída e retorno',
      km: null as number | null,
      hours: null as number | null,
    },
    ...plan.legs.map((leg, index) => ({
      key: `${leg.to}-${index}`,
      title:
        leg.toOrderId && leg.toOrderId !== plan.visits[0]?.orderId
          ? `OS ${leg.toOrderId} — ${plan.visits.find((v) => v.orderId === leg.toOrderId)?.plantName || ''}`
          : leg.toOrderId
            ? `OS ${leg.toOrderId} (OS principal)`
            : `Volta à base (${leg.to})`,
      detail: `${leg.from} → ${leg.to}`,
      km: leg.km,
      hours: leg.hours,
    })),
  ]

  return (
    <div className="rounded-lg border border-[#DFE3D4] bg-white p-3">
      <ol role="list" className="space-y-1.5">
        {stops.map((stop) => (
          <li key={stop.key} className="flex items-start gap-2 text-sm">
            <span
              className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-[#B9D232]/25 text-[0.6875rem] font-bold text-[#4D7C0F]"
              aria-hidden="true"
            >
              {stop.km == null ? '⌂' : stops.indexOf(stop)}
            </span>
            <span className="min-w-0">
              <span className="block font-medium text-foreground">{stop.title}</span>
              <span className="block text-xs text-muted-foreground">
                {stop.detail}
                {stop.km != null && (
                  <>
                    {' '}
                    · {stop.km} km · {stop.hours} h de estrada
                  </>
                )}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1 border-t border-[#DFE3D4] pt-2 text-sm">
        <span className="font-semibold text-foreground">Total: {plan.totalKm} km</span>
        <span className="font-semibold text-foreground">{plan.totalHours} h de estrada</span>
        <span className="flex items-center gap-1 font-semibold text-foreground">
          <Tent className="size-3.5 text-[#4D7C0F]" aria-hidden="true" />
          {plan.dailyRates} {plan.dailyRates === 1 ? 'diária' : 'diárias'} previstas
        </span>
      </div>
      <p className="mt-2 text-xs text-muted-foreground">
        Diárias: 1 até ~10 h de estrada; +1 diária por pernoite. A viagem não muda o status das OS —
        e incluir uma OS na viagem apenas adiciona o agendamento dela neste dia.
      </p>
    </div>
  )
}

/** Cartão de custo de uma das pontas da comparação. */
function CostCard({ option, cheapest }: { option: TripPlan['internalCost']; cheapest: boolean }) {
  return (
    <div
      className={cn(
        'rounded-lg border p-3',
        cheapest
          ? 'border-[#4D7C0F] bg-[#B9D232]/[0.14] ring-1 ring-[#4D7C0F]/30'
          : 'border-[#DFE3D4] bg-white',
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          {option.label}
        </span>
        {cheapest && (
          <Badge className="bg-[#B9D232] text-[#1A2B0A] hover:bg-[#B9D232]">Mais barato</Badge>
        )}
      </div>
      <p className="mt-1 text-lg font-bold text-foreground">{formatCurrency(option.cost)}</p>
      <p className="text-xs text-muted-foreground">{option.detail}</p>
    </div>
  )
}
