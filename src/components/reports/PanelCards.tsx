/** Widgets RESERVADOS PARA RELATÓRIOS — fora do Painel; ver src/components/reports/README.md. */
import { useEffect, useState } from 'react'
import { CalendarCheck, Clock3, FolderOpen, Repeat2 } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { SectionCard } from '@/components/dashboard/DashboardPrimitives'
import { cn } from '@/lib/utils'
import { orderService, CLOSED_STATUSES } from '@/services/orderService'
import { slaForOrder } from '@/services/orderLifecycle'
import { loadManagerIndicators, type MonthIndicators } from '@/services/managerIndicators'
import type { ServiceOrder } from '@/services/orderService'

const fmtPct = (value: number) => `${Math.round(value)}%`

interface PanelCardProps {
  label: string
  value: string
  hint: string
  tone: string
  icon: typeof FolderOpen
}

function PanelCard({ label, value, hint, tone, icon: Icon }: PanelCardProps) {
  return (
    <Card className="overflow-hidden border-border shadow-[0_1px_2px_rgba(17,19,17,0.04)]">
      <CardHeader className="pb-1">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
      </CardHeader>
      <CardContent className="pb-4">
        <div className="flex items-end justify-between gap-3">
          <p className="text-2xl font-bold tracking-tight text-foreground xl:text-3xl">{value}</p>
          <span className={cn('flex size-10 items-center justify-center rounded-xl', tone)}>
            <Icon className="size-5" aria-hidden="true" />
          </span>
        </div>
        <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>
      </CardContent>
    </Card>
  )
}

function SkeletonCards() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {[1, 2, 3, 4].map((item) => (
        <Skeleton key={item} className="h-40 w-full rounded-xl" />
      ))}
    </div>
  )
}

/**
 * Painel enxuto: 4 cartões — OS abertas, SLA no prazo, resolvidas na primeira
 * visita e reincidência em 30 dias — mais a seção de alertas (renderizada fora,
 * pelo ManagerDashboard). Com menos de 10 OS na base, mostra número absoluto em
 * vez de variação percentual.
 */
export function PanelCards() {
  const [indicators, setIndicators] = useState<MonthIndicators | null>(null)
  const [orders, setOrders] = useState<ServiceOrder[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setError(null)
    Promise.all([orderService.list(), loadManagerIndicators()])
      .then(([orderList, indicators]) => {
        if (cancelled) return
        setOrders(orderList)
        setIndicators(indicators)
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : 'Falha ao carregar os cartões.')
      })
    return () => {
      cancelled = true
    }
  }, [])

  if (error) {
    return (
      <SectionCard title="Cartões do painel" description={error}>
        <p className="text-sm text-muted-foreground">Verifique a conexão e tente novamente.</p>
      </SectionCard>
    )
  }
  if (!orders || !indicators) return <SkeletonCards />

  const total = orders.length
  const smallBase = total < 10 // menos de 10 OS: número absoluto, sem variação %
  const open = orders.filter((o) => !CLOSED_STATUSES.includes(o.status)).length
  // SLA no prazo: toda OS não vencida (semáforo de SLA fora do vermelho).
  const slaOnTime = orders.filter((o) => slaForOrder(o).level !== 'vermelho').length
  const firstVisit = indicators.firstVisit.current
  const firstVisitTotal = indicators.firstVisit.total
  const firstVisitRate = firstVisitTotal ? Math.round((firstVisit / firstVisitTotal) * 100) : 0
  const rework = indicators.rework.current

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <PanelCard
        icon={FolderOpen}
        label="OS abertas"
        value={open.toLocaleString('pt-BR')}
        hint={smallBase ? `${open} de ${total} OS na base` : `${total} OS na base`}
        tone="bg-primary/20 text-primary-foreground"
      />
      <PanelCard
        icon={Clock3}
        label="SLA no prazo"
        value={smallBase ? `${slaOnTime} OS` : fmtPct(total ? (slaOnTime / total) * 100 : 0)}
        hint={`${slaOnTime} de ${total} OS dentro do prazo`}
        tone="bg-[#2E7D32]/10 text-[#2E7D32]"
      />
      <PanelCard
        icon={CalendarCheck}
        label="Resolvidas na 1ª visita"
        value={smallBase ? `${firstVisit} OS` : fmtPct(firstVisitRate)}
        hint={`${firstVisit} de ${firstVisitTotal} OS concluídas em ${indicators.monthLabel}`}
        tone="bg-[#E0A100]/15 text-[#7A5800]"
      />
      <PanelCard
        icon={Repeat2}
        label="Reincidência 30 dias"
        value={`${rework} OS`}
        hint="Nova OS no mesmo ativo em até 30 dias"
        tone="bg-[#C62828]/10 text-[#B32222]"
      />
    </div>
  )
}
