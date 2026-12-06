import { useEffect, useMemo, useState, type ReactNode } from 'react'
import {
  Banknote,
  CalendarCheck,
  CheckCircle2,
  CircleGauge,
  Clock3,
  FileCheck2,
  FileWarning,
  Gauge,
  PackageSearch,
  TrendingDown,
  TrendingUp,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { cn } from '@/lib/utils'
import type { KpiMetric } from '@/services/dashboardService'
import { STATUS_STYLES, slaForOrder } from '@/services/orderLifecycle'
import type { OrderStatus, Priority } from '@/services/orderService'

export function formatCurrency(value: number): string {
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
    maximumFractionDigits: 0,
  }).format(value)
}

export function formatDate(value?: string): string {
  if (!value) return 'Não informado'
  return new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' })
    .format(new Date(`${value.slice(0, 10)}T12:00:00`))
    .replace('.', '')
}

export function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('pt-BR', {
    day: '2-digit',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  })
    .format(new Date(value))
    .replace('.', '')
}

const statusStyles = STATUS_STYLES

const priorityStyles: Record<Priority, string> = {
  Baixa: 'border-[#6B6B6B]/25 bg-[#6B6B6B]/[0.10] text-[#4F4F4F]',
  Média: 'border-[#111311]/15 bg-[#111311]/[0.06] text-[#111311]',
  Alta: 'border-[#E0A100]/35 bg-[#E0A100]/[0.14] text-[#7A5800]',
  Crítica: 'border-[#C62828]/30 bg-[#C62828]/[0.10] text-[#B32222]',
}

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge variant="outline" className={cn('font-semibold', statusStyles[status])}>
      {status}
    </Badge>
  )
}

/** Semáforo de SLA: verde no prazo, amarelo a 70% do prazo, vermelho vencido. */
export function SlaBadge({
  deadline,
  openedAt,
  status,
}: {
  deadline?: string
  openedAt?: string
  status: OrderStatus
}) {
  if (!deadline || !openedAt) return <span className="text-xs text-muted-foreground">—</span>
  const sla = slaForOrder({ deadline, openedAt, status })
  return (
    <Badge variant="outline" className={cn('font-semibold', sla.className)} title={sla.label}>
      <span
        className={cn(
          'mr-1.5 size-2 rounded-full',
          sla.level === 'verde' && 'bg-[#2E7D32]',
          sla.level === 'amarelo' && 'bg-[#E0A100]',
          sla.level === 'vermelho' && 'bg-[#C62828]',
        )}
        aria-hidden="true"
      />
      <span className="sr-only">{`SLA: ${sla.label}. `}</span>
      {sla.level === 'vermelho'
        ? `Vencido (${sla.elapsedPct >= 100 ? '100' : String(sla.elapsedPct)}%)`
        : `${sla.elapsedPct}% do prazo`}
    </Badge>
  )
}

export function PriorityBadge({ priority }: { priority: Priority }) {
  return (
    <Badge variant="outline" className={cn('font-semibold', priorityStyles[priority])}>
      {priority}
    </Badge>
  )
}

interface SectionCardProps {
  title: string
  description?: string
  action?: ReactNode
  children: ReactNode
  className?: string
  contentClassName?: string
}

export function SectionCard({
  title,
  description,
  action,
  children,
  className,
  contentClassName,
}: SectionCardProps) {
  return (
    <Card className={cn('border-border shadow-[0_1px_2px_rgba(17,19,17,0.04)]', className)}>
      <CardHeader className="flex flex-row items-start justify-between gap-4 space-y-0 pb-4">
        <div className="min-w-0">
          <CardTitle>
            <h2 className="text-base font-bold tracking-tight text-foreground sm:text-lg">
              {title}
            </h2>
          </CardTitle>
          {description && (
            <CardDescription className="mt-1.5 leading-relaxed">{description}</CardDescription>
          )}
        </div>
        {action}
      </CardHeader>
      <CardContent className={contentClassName}>{children}</CardContent>
    </Card>
  )
}

export function EmptyState({ title, description }: { title: string; description: string }) {
  return (
    <div className="flex min-h-48 flex-col items-center justify-center rounded-xl border border-dashed border-border bg-muted/35 px-6 py-8 text-center">
      <span className="mb-3 flex size-11 items-center justify-center rounded-full bg-primary/15 text-primary-foreground">
        <CheckCircle2 className="size-5" aria-hidden="true" />
      </span>
      <p className="font-semibold text-foreground">{title}</p>
      <p className="mt-1 max-w-sm text-sm leading-relaxed text-muted-foreground">{description}</p>
    </div>
  )
}

function useAnimatedValue(target: number): number {
  const [value, setValue] = useState(0)

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reducedMotion) {
      setValue(target)
      return
    }
    let frame = 0
    const started = performance.now()
    const duration = 450
    const animate = (now: number) => {
      const progress = Math.min(1, (now - started) / duration)
      const eased = 1 - Math.pow(1 - progress, 3)
      setValue(target * eased)
      if (progress < 1) frame = window.requestAnimationFrame(animate)
    }
    frame = window.requestAnimationFrame(animate)
    return () => window.cancelAnimationFrame(frame)
  }, [target])

  return value
}

const metricIcons = {
  open: FileWarning,
  concluded: FileCheck2,
  sla: Gauge,
  revenue: Banknote,
  average: Clock3,
  today: CalendarCheck,
  running: CircleGauge,
  late: FileWarning,
  parts: PackageSearch,
  'open-proposals': FileWarning,
  conversion: TrendingUp,
  negotiation: Banknote,
  'new-clients': TrendingUp,
  'my-open': FileWarning,
  'my-concluded': FileCheck2,
  'my-sla': Gauge,
}

const toneStyles = {
  primary: 'bg-primary/20 text-primary-foreground',
  success: 'bg-[#2E7D32]/10 text-[#2E7D32]',
  warning: 'bg-[#E0A100]/15 text-[#7A5800]',
  danger: 'bg-[#C62828]/10 text-[#B32222]',
  info: 'bg-[#6B6B6B]/10 text-[#4F4F4F]',
}

function formatMetric(metric: KpiMetric, value: number): string {
  if (metric.format === 'currency') return formatCurrency(value)
  if (metric.format === 'percent') return `${Math.round(value)}%`
  if (metric.format === 'days') return `${value.toFixed(1).replace('.', ',')} dias`
  return Math.round(value).toLocaleString('pt-BR')
}

function KpiCard({ metric }: { metric: KpiMetric }) {
  const animatedValue = useAnimatedValue(metric.value)
  const Icon = metricIcons[metric.id as keyof typeof metricIcons] ?? CircleGauge
  const trendPositive = (metric.trend ?? 0) >= 0
  const TrendIcon = trendPositive ? TrendingUp : TrendingDown

  return (
    <Card className="overflow-hidden border-border shadow-[0_1px_2px_rgba(17,19,17,0.04)]">
      <CardContent className="p-5">
        <div className="flex items-start justify-between gap-3">
          <span
            className={cn(
              'flex size-10 items-center justify-center rounded-xl',
              toneStyles[metric.tone],
            )}
          >
            <Icon className="size-5" aria-hidden="true" />
          </span>
          {metric.trend !== undefined && (
            <span
              className={cn(
                'flex items-center gap-1 rounded-full px-2 py-1 text-xs font-bold',
                trendPositive ? 'bg-[#2E7D32]/10 text-[#2E7D32]' : 'bg-[#C62828]/10 text-[#B32222]',
              )}
            >
              <TrendIcon className="size-3.5" aria-hidden="true" />
              {Math.abs(metric.trend).toLocaleString('pt-BR')}%
            </span>
          )}
        </div>
        <p className="mt-5 text-sm font-medium text-muted-foreground">{metric.label}</p>
        <p className="mt-1 text-2xl font-bold tracking-tight text-foreground xl:text-3xl">
          {formatMetric(metric, animatedValue)}
        </p>
        <p className="mt-1.5 text-xs text-muted-foreground">{metric.hint}</p>
      </CardContent>
    </Card>
  )
}

export function KpiGrid({ metrics }: { metrics: KpiMetric[] }) {
  return (
    <div
      className={cn(
        'grid gap-4',
        metrics.length === 5
          ? 'sm:grid-cols-2 xl:grid-cols-5'
          : metrics.length === 3
            ? 'sm:grid-cols-3'
            : 'sm:grid-cols-2 xl:grid-cols-4',
      )}
    >
      {metrics.map((metric) => (
        <KpiCard key={metric.id} metric={metric} />
      ))}
    </div>
  )
}

export function DashboardIntro({
  eyebrow,
  title,
  description,
  aside,
}: {
  eyebrow: string
  title: string
  description: string
  aside?: ReactNode
}) {
  return (
    <div className="relative overflow-hidden rounded-2xl border border-primary/30 bg-gradient-to-r from-primary/[0.18] via-card to-card p-5 shadow-[0_1px_2px_rgba(17,19,17,0.04)] sm:p-6">
      <div
        className="absolute -right-16 -top-20 size-56 rounded-full border-[2rem] border-primary/[0.10]"
        aria-hidden="true"
      />
      <div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
        <div>
          <p className="font-display text-xs font-bold uppercase tracking-[0.16em] text-[#4D7C0F]">
            {eyebrow}
          </p>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
            {title}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted-foreground sm:text-base">
            {description}
          </p>
        </div>
        {aside}
      </div>
    </div>
  )
}

export function DashboardSkeleton() {
  return (
    <div className="space-y-6" aria-label="Carregando painel" aria-busy="true">
      <Skeleton className="h-36 w-full rounded-2xl" />
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        {[1, 2, 3, 4].map((item) => (
          <Skeleton key={item} className="h-40 w-full rounded-xl" />
        ))}
      </div>
      <div className="grid gap-5 xl:grid-cols-2">
        <Skeleton className="h-80 w-full rounded-xl" />
        <Skeleton className="h-80 w-full rounded-xl" />
      </div>
    </div>
  )
}
