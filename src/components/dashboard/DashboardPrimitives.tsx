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

const statusStyles: Record<OrderStatus, string> = {
  Aberta: 'border-[#5A6B7D]/20 bg-[#5A6B7D]/[0.12] text-[#3E4D5C]',
  Agendada: 'border-[#3B7FBF]/20 bg-[#3B7FBF]/[0.12] text-[#245C8E]',
  'Em Execução': 'border-[#7E990E]/20 bg-[#7E990E]/[0.14] text-[#506306]',
  'Aguardando Peça': 'border-[#E5A63B]/25 bg-[#E5A63B]/[0.14] text-[#855B10]',
  Concluída: 'border-[#3F8F4F]/20 bg-[#3F8F4F]/[0.12] text-[#276836]',
  Cancelada: 'border-[#72796B]/20 bg-[#72796B]/[0.12] text-[#535A4D]',
}

const priorityStyles: Record<Priority, string> = {
  Baixa: 'border-[#72796B]/20 bg-[#72796B]/[0.12] text-[#535A4D]',
  Média: 'border-[#3B7FBF]/20 bg-[#3B7FBF]/[0.12] text-[#245C8E]',
  Alta: 'border-[#E5A63B]/25 bg-[#E5A63B]/[0.14] text-[#855B10]',
  Crítica: 'border-[#D2544A]/20 bg-[#D2544A]/[0.12] text-[#9A302A]',
}

export function StatusBadge({ status }: { status: OrderStatus }) {
  return (
    <Badge variant="outline" className={cn('font-semibold', statusStyles[status])}>
      {status}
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
    <Card className={cn('border-border/90 shadow-[0_1px_2px_rgba(32,38,27,0.03)]', className)}>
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
  primary: 'bg-primary/15 text-primary-foreground',
  success: 'bg-[#3F8F4F]/10 text-[#2C713A]',
  warning: 'bg-[#E5A63B]/15 text-[#855B10]',
  danger: 'bg-[#D2544A]/10 text-[#A23B34]',
  info: 'bg-[#3B7FBF]/10 text-[#28679F]',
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
    <Card className="overflow-hidden border-border/90 shadow-[0_1px_2px_rgba(32,38,27,0.03)]">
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
                trendPositive ? 'bg-[#3F8F4F]/10 text-[#2C713A]' : 'bg-[#D2544A]/10 text-[#A23B34]',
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
    <div className="relative overflow-hidden rounded-2xl border border-primary/20 bg-gradient-to-r from-primary/[0.13] via-card to-card p-5 shadow-[0_1px_2px_rgba(32,38,27,0.03)] sm:p-6">
      <div
        className="absolute -right-16 -top-20 size-56 rounded-full border-[2rem] border-primary/[0.07]"
        aria-hidden="true"
      />
      <div className="relative flex flex-col justify-between gap-5 sm:flex-row sm:items-center">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-primary-foreground">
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
