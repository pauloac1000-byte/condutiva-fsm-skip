/** Widgets RESERVADOS PARA RELATÓRIOS — fora do Painel; ver src/components/reports/README.md. */
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { SectionCard } from '@/components/dashboard/DashboardPrimitives'
import { cn } from '@/lib/utils'
import { orderService } from '@/services/orderService'
import { slaForOrder } from '@/services/orderLifecycle'
import { loadManagerIndicators } from '@/services/managerIndicators'
import type { Order } from '@/services/orderService'
import { useEffect, useState } from 'react'

const fmtPct = (value: number) => `${Math.round(value)}%`

function PanelCard({
  label,
  value,
  hint,
  tone,
}: {
  label: string
  value: string
  hint: string
  tone: string
}) {
  return (
    <Card className="overflow-hidden border-border shadow-[0_1px_2px_rgba(17,19,17,0.04)]">
      <CardHeader className="pb-1">
        <CardTitle className="text-sm font-medium text-muted-foreground">{label}</CardTitle>
      </CardHeader>
      <CardContent className="pb-4">
        <div className="flex items-end justify-between gap-3">
          <p className="text-2xl font-bold tracking-tight text-foreground xl:text-3xl">{value}</p>
          <span className={cn('flex size-10 items-center justify-center rounded-xl', tone)}>
            {hint}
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
  const [orders, setOrders] = useState<Order[] | null>(null)
  const [firstVisit, setFirstVisit] = useState<number | null>(null)
  const [rework, setRework] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setError(null)
    Promise.all([orderService.list(), loadManagerIndicators()])
      .then(([orderList, indicators]) => {
        if (cancelled) return
        setOrders(orderList)
        setFirstVisit(indicators.firstVisit.current)
        setRework(indicators.rework.current)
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
  if (!orders || firstVisit === null || rework === null) return <SkeletonCards />

  const total = orders.length
  const smallBase = total < 10 // menos de 10 OS: número absoluto, sem variação %
  const open = orders.filter((o) => o.status === 'Aberta').length
  const slaOnTime = orders.filter((o) => {
    const sla = slaForOrder(o)
    return !sla || !sla.isLate
  }).length

  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      <PanelCard
        label="OS abertas"
        value={open.toLocaleString('pt-BR')}
        hint={smallBase ? `${open} de ${total} OS na base` : `${total} OS na base`}
        tone="bg-primary/20 text-primary-foreground"
      />
      <PanelCard
        label="SLA no prazo"
        value={smallBase ? `${slaOnTime} OS` : fmtPct(total ? (slaOnTime / total) * 100 : 0)}
        hint={
          smallBase
            ? `${slaOnTime} de ${total} OS dentro do prazo`
            : `${slaOnTime} de ${total} OS dentro do prazo`
        }
        tone="bg-[#2E7D32]/10 text-[#2E7D32]"
      />
      <PanelCard
        label="Resolvidas na 1ª visita"
        value={smallBase ? `${firstVisit} OS` : `${fmtPct(indicatorsRate(firstVisit, total))}%`}
        hint={
          smallBase ? `${firstVisit} de ${total} OS no mês` : `${firstVisit} de ${total} OS no mês`
        }
        tone="bg-[#E0A100]/15 text-[#7A5800]"
      />
      <PanelCard
        label="Reincidência 30 dias"
        value={`${rework} OS`}
        hint="Nova OS no mesmo ativo em até 30 dias"
        tone="bg-[#C62828]/10 text-[#B32222]"
      />
    </div>
  )
}
