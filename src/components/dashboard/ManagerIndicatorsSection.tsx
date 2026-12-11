/**
 * Indicadores do mês — seção do Painel do Gestor. Mostra OS concluídas por
 * técnico por semana, resolvidas na primeira visita, retrabalho em 30 dias e
 * dias entre conclusão e validação, cada um com a variação contra o mês
 * anterior. Dados reais via managerIndicators (coleções do PocketBase).
 */
import { useEffect, useState } from 'react'
import { cn } from '@/lib/utils'
import {
  CalendarCheck,
  Clock3,
  RefreshCw,
  Repeat2,
  TrendingDown,
  TrendingUp,
  UserCheck,
} from 'lucide-react'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { SectionCard } from '@/components/dashboard/DashboardPrimitives'
import {
  firstVisitVariation,
  loadManagerIndicators,
  variationOf,
  type MonthIndicators,
} from '@/services/managerIndicators'

function TrendPill({ delta, goodWhenUp }: { delta: number; goodWhenUp: boolean }) {
  const good = goodWhenUp ? delta >= 0 : delta <= 0
  const Icon = delta >= 0 ? TrendingUp : TrendingDown
  return (
    <span
      className={cn(
        'flex items-center gap-1 rounded-full px-2 py-1 text-xs font-bold',
        good ? 'bg-[#2E7D32]/10 text-[#2E7D32]' : 'bg-[#C62828]/10 text-[#B32222]',
      )}
    >
      <Icon className="size-3.5" aria-hidden="true" />
      {delta >= 0 ? '+' : '−'}
      {Math.abs(delta).toLocaleString('pt-BR')}%
    </span>
  )
}

function KpiTile({
  icon: Icon,
  iconTone,
  label,
  value,
  hint,
  trend,
  goodWhenUp = true,
  trendSuffix,
}: {
  icon: typeof Clock3
  iconTone: string
  label: string
  value: string
  hint: string
  trend?: number
  goodWhenUp?: boolean
  trendSuffix?: string
}) {
  return (
    <Card className="overflow-hidden border-border shadow-[0_1px_2px_rgba(17,19,17,0.04)]">
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <span className={`flex size-10 items-center justify-center rounded-xl ${iconTone}`}>
            <Icon className="size-5" aria-hidden="true" />
          </span>
          {trend !== undefined && (
            <span className="flex flex-col items-end gap-1">
              <TrendPill delta={trend} goodWhenUp={goodWhenUp} />
              {trendSuffix && (
                <span className="text-[11px] text-muted-foreground">{trendSuffix}</span>
              )}
            </span>
          )}
        </div>
        <p className="mt-5 text-sm font-medium text-muted-foreground">{label}</p>
        <p className="mt-1 text-2xl font-bold tracking-tight text-foreground xl:text-3xl">
          {value}
        </p>
        <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  )
}

const fmtDays = (value: number) => `${value.toFixed(1).replace('.', ',')} dias`

function SkeletonTiles() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[1, 2, 3, 4].map((item) => (
        <Skeleton key={item} className="h-40 w-full rounded-xl" />
      ))}
    </div>
  )
}

function ErrorMessage({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <SectionCard
      title="Indicadores do mês"
      description="Não foi possível carregar os indicadores agora."
      action={
        <button
          type="button"
          onClick={onRetry}
          className="flex items-center gap-2 rounded-lg border border-border bg-card px-3 py-2 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
        >
          <RefreshCw className="size-4" aria-hidden="true" />
          Tentar novamente
        </button>
      }
    >
      <p className="text-sm leading-relaxed text-muted-foreground">{message}</p>
    </SectionCard>
  )
}

function TechnicianWeekTable({ data }: { data: MonthIndicators['perTechnicianWeek'] }) {
  if (!data.length) {
    return (
      <p className="text-sm leading-relaxed text-muted-foreground">
        Nenhuma OS concluída neste mês ainda — a tabela preenche conforme as conclusões são
        registradas.
      </p>
    )
  }
  const header = data[0].weeks.map((week) => week.label)
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[36rem] text-sm">
        <caption className="sr-only">OS concluídas por técnico, por semana do mês</caption>
        <thead>
          <tr className="border-b border-border text-left text-xs uppercase tracking-wide text-muted-foreground">
            <th scope="col" className="py-2 pr-4 font-semibold">
              Técnico
            </th>
            {header.map((label) => (
              <th scope="col" key={label} className="py-2 pr-4 text-center font-semibold">
                {label}
              </th>
            ))}
            <th scope="col" className="py-2 text-center font-semibold">
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr key={row.technicianId} className="border-b border-border/60 last:border-0">
              <th scope="row" className="py-2.5 pr-4 text-left font-medium text-foreground">
                {row.technicianName}
              </th>
              {row.weeks.map((week) => (
                <td
                  key={week.label}
                  className="py-2.5 pr-4 text-center tabular-nums text-foreground"
                >
                  {week.count}
                </td>
              ))}
              <td className="py-2.5 text-center font-bold tabular-nums text-foreground">
                {row.total}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function ManagerIndicatorsSection() {
  const [indicators, setIndicators] = useState<MonthIndicators | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)

  useEffect(() => {
    let cancelled = false
    setError(null)
    loadManagerIndicators()
      .then((result) => {
        if (!cancelled) setIndicators(result)
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : 'Falha ao carregar indicadores.')
      })
    return () => {
      cancelled = true
    }
  }, [reloadKey])

  if (error) {
    return <ErrorMessage message={error} onRetry={() => setReloadKey((key) => key + 1)} />
  }
  if (!indicators) return <SkeletonTiles />

  const firstVisitDelta = firstVisitVariation(indicators)
  const reworkDelta = variationOf(indicators.rework.current, indicators.rework.previous)
  const validationDelta = variationOf(
    indicators.validationDays.current,
    indicators.validationDays.previous,
  )
  const weekTotal = indicators.perTechnicianWeek.reduce((sum, row) => sum + row.total, 0)

  return (
    <SectionCard
      title="Indicadores do mês"
      description={`${indicators.monthLabel} comparado a ${indicators.previousMonthLabel.toLowerCase()}`}
    >
      <div className="space-y-6">
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <KpiTile
            icon={UserCheck}
            iconTone="bg-primary/20 text-primary-foreground"
            label="OS concluídas por técnico"
            value={weekTotal.toLocaleString('pt-BR')}
            hint="Distribuição por semana na tabela abaixo."
          />
          <KpiTile
            icon={CalendarCheck}
            iconTone="bg-[#2E7D32]/10 text-[#2E7D32]"
            label="Resolvidas na primeira visita"
            value={`${indicators.firstVisit.currentRate}%`}
            hint={`${indicators.firstVisit.current} de ${indicators.firstVisit.total} OS concluídas no mês.`}
            trend={firstVisitDelta}
            trendSuffix={`${indicators.firstVisit.previousRate}% em ${indicators.previousMonthLabel.toLowerCase()}`}
          />
          <KpiTile
            icon={Repeat2}
            iconTone="bg-[#C62828]/10 text-[#B32222]"
            label="Retrabalho (30 dias)"
            value={indicators.rework.current.toLocaleString('pt-BR')}
            hint="Nova OS no mesmo ativo em até 30 dias de uma concluída."
            trend={reworkDelta}
            goodWhenUp={false}
            trendSuffix={`${indicators.rework.previous} em ${indicators.previousMonthLabel.toLowerCase()}`}
          />
          <KpiTile
            icon={Clock3}
            iconTone="bg-[#E0A100]/15 text-[#7A5800]"
            label="Dias até a validação"
            value={fmtDays(indicators.validationDays.current)}
            hint="Média entre conclusão da OS e aval do Gestor."
            trend={validationDelta}
            goodWhenUp={false}
            trendSuffix={`${fmtDays(indicators.validationDays.previous)} em ${indicators.previousMonthLabel.toLowerCase()}`}
          />
        </div>

        <div>
          <h3 className="text-sm font-bold text-foreground">
            OS concluídas por técnico, por semana
          </h3>
          <p className="mb-3 text-xs text-muted-foreground">
            Semanas do mês corrente (segunda a domingo); soma por técnico na última coluna.
          </p>
          <TechnicianWeekTable data={indicators.perTechnicianWeek} />
        </div>

        <p className="text-xs text-muted-foreground">
          Validação registrada em {indicators.validationDays.count} de{' '}
          {indicators.validationDays.concludedCurrent} OS concluídas no mês (aval do Gestor em
          "ordem_aceites").
        </p>
      </div>
    </SectionCard>
  )
}
