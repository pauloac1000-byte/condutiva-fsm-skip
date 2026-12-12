// RESERVADO PARA RELATÓRIOS: os gráficos abaixo saíram do Painel enxuto
// (decisão do usuário — Painel só com 4 cartões + alertas) e ficam guardados
// aqui para a futura tela de Relatórios. Nenhum deles é renderizado no Painel.
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'

import { EmptyState, SectionCard, formatCurrency } from '@/components/dashboard/DashboardPrimitives'
import { cn } from '@/lib/utils'
import { STATUS_CHART_COLORS } from '@/services/orderLifecycle'
import type { DashboardData } from '@/services/dashboardService'

// Cores por status vêm do ciclo de vida (12 status) — fonte única no orderLifecycle.
const STATUS_COLORS: Record<string, string> = STATUS_CHART_COLORS
const SERIES_COLORS = ['#B9D232', '#4D7C0F', '#111311', '#E0A100', '#2E7D32', '#C62828']

const tooltipStyle = {
  border: '1px solid #DFE3D4',
  borderRadius: '10px',
  boxShadow: '0 12px 30px rgba(17, 19, 17, 0.10)',
  fontSize: '12px',
  color: '#111311',
}

export function FlowChart({ data }: { data: DashboardData['charts']['flow'] }) {
  const total = data.reduce((sum, item) => sum + item.created + item.concluded, 0)
  return (
    <SectionCard title="Fluxo de OS" description="Ordens abertas e concluídas ao longo do período.">
      {total === 0 ? (
        <EmptyState
          title="Sem fluxo no período"
          description="Não há ordens abertas ou concluídas neste intervalo."
        />
      ) : (
        <>
          <p className="sr-only">
            Foram registradas {data.reduce((sum, item) => sum + item.created, 0)} aberturas e{' '}
            {data.reduce((sum, item) => sum + item.concluded, 0)} conclusões no período.
          </p>
          <div
            className="mb-3 flex flex-wrap gap-4 text-xs font-medium text-muted-foreground"
            aria-hidden="true"
          >
            <span className="flex items-center gap-2">
              <span className="h-0.5 w-5 bg-primary" />
              Abertas
            </span>
            <span className="flex items-center gap-2">
              <span className="h-0.5 w-5 bg-[#6B6B6B]" />
              Concluídas
            </span>
          </div>
          <div className="h-64 w-full" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={data} margin={{ top: 8, right: 8, left: -24, bottom: 0 }}>
                <defs>
                  <linearGradient id="flowCreated" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#B9D232" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="#B9D232" stopOpacity={0} />
                  </linearGradient>
                  <linearGradient id="flowConcluded" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="#6B6B6B" stopOpacity={0.2} />
                    <stop offset="100%" stopColor="#6B6B6B" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="#DFE3D4" strokeDasharray="4 4" vertical={false} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#6B6B6B', fontSize: 11 }}
                />
                <YAxis
                  allowDecimals={false}
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#6B6B6B', fontSize: 11 }}
                />
                <Tooltip contentStyle={tooltipStyle} />
                <Area
                  type="monotone"
                  dataKey="created"
                  name="Abertas"
                  stroke="#B9D232"
                  strokeWidth={2.5}
                  fill="url(#flowCreated)"
                />
                <Area
                  type="monotone"
                  dataKey="concluded"
                  name="Concluídas"
                  stroke="#6B6B6B"
                  strokeWidth={2.5}
                  fill="url(#flowConcluded)"
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </SectionCard>
  )
}

export function StatusDonut({
  data,
  title = 'Status das Ordens',
  description = 'Distribuição atual da operação.',
}: {
  data: DashboardData['charts']['status']
  title?: string
  description?: string
}) {
  const total = data.reduce((sum, item) => sum + item.value, 0)
  let offset = 0
  const gradient = data
    .map((item) => {
      const start = total ? (offset / total) * 100 : 0
      offset += item.value
      const end = total ? (offset / total) * 100 : 0
      return `${STATUS_COLORS[item.label]} ${start}% ${end}%`
    })
    .join(', ')

  return (
    <SectionCard title={title} description={description}>
      {total === 0 ? (
        <EmptyState
          title="Sem ordens para exibir"
          description="A distribuição aparecerá quando houver dados."
        />
      ) : (
        <div className="grid items-center gap-6 sm:grid-cols-[10rem_1fr]">
          <div
            className="relative mx-auto size-40 rounded-full"
            style={{ background: `conic-gradient(${gradient})` }}
            role="img"
            aria-label={`Distribuição de ${total} ordens por status`}
          >
            <div className="absolute inset-7 flex flex-col items-center justify-center rounded-full bg-card">
              <strong className="text-2xl text-foreground">{total}</strong>
              <span className="text-xs text-muted-foreground">ordens</span>
            </div>
          </div>
          <ul className="space-y-2.5" role="list">
            {data.map((item) => (
              <li key={item.label} className="flex items-center justify-between gap-3 text-sm">
                <span className="flex min-w-0 items-center gap-2 text-muted-foreground">
                  <span
                    className="size-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: STATUS_COLORS[item.label] }}
                    aria-hidden="true"
                  />
                  {item.label}
                </span>
                <strong className="text-foreground">{item.value}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
    </SectionCard>
  )
}

export function ServiceTypeChart({ data }: { data: DashboardData['charts']['serviceTypes'] }) {
  const max = Math.max(...data.map((item) => item.value), 0)
  return (
    <SectionCard
      title="OS por Tipo de Serviço"
      description="Concentração da demanda por especialidade."
    >
      {max === 0 ? (
        <EmptyState
          title="Sem tipos de serviço"
          description="Nenhuma ordem foi encontrada para esta análise."
        />
      ) : (
        <ul className="space-y-4" role="list">
          {data.map((item, index) => (
            <li key={item.label}>
              <div className="mb-1.5 flex items-end justify-between gap-3 text-sm">
                <span className="text-muted-foreground">{item.label}</span>
                <strong>{item.value}</strong>
              </div>
              <div className="h-2.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${(item.value / max) * 100}%`,
                    backgroundColor: SERIES_COLORS[index % SERIES_COLORS.length],
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  )
}

export function RevenueChart({ data }: { data: DashboardData['charts']['revenue'] }) {
  const max = Math.max(...data.map((item) => item.value), 0)
  const bestIndex = data.findIndex((item) => item.value === max)
  return (
    <SectionCard title="Receita por Período" description="Valores faturados em ordens concluídas.">
      {max === 0 ? (
        <EmptyState
          title="Sem faturamento no período"
          description="Os valores aparecerão quando houver ordens faturadas."
        />
      ) : (
        <>
          <p className="sr-only">O melhor intervalo faturou {formatCurrency(max)}.</p>
          <div className="h-64 w-full" aria-hidden="true">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data} margin={{ top: 8, right: 4, left: -10, bottom: 0 }}>
                <CartesianGrid stroke="#DFE3D4" strokeDasharray="4 4" vertical={false} />
                <XAxis
                  dataKey="label"
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#6B6B6B', fontSize: 11 }}
                />
                <YAxis
                  axisLine={false}
                  tickLine={false}
                  tick={{ fill: '#6B6B6B', fontSize: 10 }}
                  tickFormatter={(value) => `${Math.round(Number(value) / 1000)}k`}
                />
                <Tooltip
                  contentStyle={tooltipStyle}
                  formatter={(value) => formatCurrency(Number(value))}
                />
                <Bar dataKey="value" name="Receita" radius={[6, 6, 0, 0]}>
                  {data.map((item, index) => (
                    <Cell key={item.label} fill={index === bestIndex ? '#E0A100' : '#B9D232'} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </>
      )}
    </SectionCard>
  )
}

export function TeamChart({ data }: { data: DashboardData['charts']['team'] }) {
  return (
    <SectionCard title="Desempenho da Equipe" description="Entregas no período e ocupação atual.">
      {data.length === 0 ? (
        <EmptyState
          title="Equipe sem dados"
          description="A utilização aparecerá quando houver técnicos cadastrados."
        />
      ) : (
        <ul className="space-y-4" role="list">
          {data.map((item) => (
            <li key={item.label}>
              <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
                <span className="font-medium text-foreground">{item.label}</span>
                <span className="text-xs text-muted-foreground">
                  <strong className="text-foreground">{item.concluded}</strong> concluídas ·{' '}
                  {item.utilization}%
                </span>
              </div>
              <div className="h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn(
                    'h-full rounded-full',
                    item.utilization >= 90 ? 'bg-[#E0A100]' : 'bg-primary',
                  )}
                  style={{ width: `${item.utilization}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      )}
    </SectionCard>
  )
}

export function FunnelChart({ data }: { data: DashboardData['charts']['funnel'] }) {
  const max = Math.max(...data.map((item) => item.count), 0)
  return (
    <SectionCard
      title="Funil de Propostas"
      description="Avanço das oportunidades até o fechamento."
    >
      {max === 0 ? (
        <EmptyState
          title="Funil vazio"
          description="As etapas aparecerão quando houver propostas."
        />
      ) : (
        <div className="space-y-2.5">
          {data.map((item, index) => {
            const width = 48 + (item.count / max) * 52
            return (
              <div
                key={item.stage}
                className={cn(
                  'mx-auto flex min-h-12 items-center justify-between gap-3 rounded-lg px-4 text-sm font-semibold shadow-sm',
                  index % SERIES_COLORS.length === 0 ? 'text-[#111311]' : 'text-white',
                )}
                style={{
                  width: `${width}%`,
                  backgroundColor: SERIES_COLORS[index % SERIES_COLORS.length],
                }}
              >
                <span>{item.stage}</span>
                <span>{item.count}</span>
              </div>
            )
          })}
        </div>
      )}
    </SectionCard>
  )
}

export function SegmentDonut({ data }: { data: DashboardData['charts']['segments'] }) {
  const total = data.reduce((sum, item) => sum + item.value, 0)
  let offset = 0
  const gradient = data
    .map((item, index) => {
      const start = total ? (offset / total) * 100 : 0
      offset += item.value
      const end = total ? (offset / total) * 100 : 0
      return `${SERIES_COLORS[index % SERIES_COLORS.length]} ${start}% ${end}%`
    })
    .join(', ')
  return (
    <SectionCard
      title="Clientes por Segmento"
      description="Composição atual da carteira e dos prospects."
    >
      {total === 0 ? (
        <EmptyState
          title="Sem clientes"
          description="A segmentação aparecerá quando houver dados."
        />
      ) : (
        <div className="grid items-center gap-6 sm:grid-cols-[10rem_1fr]">
          <div
            className="relative mx-auto size-40 rounded-full"
            style={{ background: `conic-gradient(${gradient})` }}
            role="img"
            aria-label={`${total} clientes distribuídos em ${data.length} segmentos`}
          >
            <div className="absolute inset-7 flex flex-col items-center justify-center rounded-full bg-card">
              <strong className="text-2xl">{total}</strong>
              <span className="text-xs text-muted-foreground">clientes</span>
            </div>
          </div>
          <ul className="space-y-2.5" role="list">
            {data.map((item, index) => (
              <li key={item.label} className="flex items-center justify-between gap-3 text-sm">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <span
                    className="size-2.5 rounded-full"
                    style={{ backgroundColor: SERIES_COLORS[index % SERIES_COLORS.length] }}
                    aria-hidden="true"
                  />
                  {item.label}
                </span>
                <strong>{item.value}</strong>
              </li>
            ))}
          </ul>
        </div>
      )}
    </SectionCard>
  )
}
