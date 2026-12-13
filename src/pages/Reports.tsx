import { useEffect, useMemo, useState } from 'react'
import { Download, Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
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
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { EmptyState, SectionCard, formatCurrency } from '@/components/dashboard/DashboardPrimitives'
import { StatusDonut, TeamChart, RevenueChart } from '@/components/reports/DashboardCharts'
import { useProfile } from '@/contexts/ProfileContext'
import { buildCsv, downloadCsv, type CsvValue } from '@/lib/csv'
import type { DashboardData } from '@/services/dashboardService'
import type { OrderStatus } from '@/services/domainTypes'
import {
  reportsService,
  type OperationRow,
  type ReportFilters,
  type ReportOption,
  type ReportsData,
  type RevenueRow,
  type TeamRow,
} from '@/services/reportsService'

type TabKey = 'operacao' | 'equipe' | 'faturamento'

const PERIOD_OPTIONS: Array<{ value: string; label: string }> = [
  { value: '7', label: 'Últimos 7 dias' },
  { value: '30', label: 'Últimos 30 dias' },
  { value: '90', label: 'Últimos 90 dias' },
]

function periodLabelText(period: number): string {
  return PERIOD_OPTIONS.find((option) => option.value === String(period))?.label ?? `${period} dias`
}

function useDocumentTitle(suffix: string) {
  useEffect(() => {
    document.title = `Relatórios | Condutiva FSM${suffix ? ` — ${suffix}` : ''}`
  }, [suffix])
}

function ReportFiltersBar({
  filters,
  onChange,
  clientOptions,
  technicianOptions,
}: {
  filters: ReportFilters
  onChange: (next: ReportFilters) => void
  clientOptions: ReportOption[]
  technicianOptions: ReportOption[]
}) {
  return (
    <Card className="border-border shadow-[0_1px_2px_rgba(17,19,17,0.04)]">
      <CardContent className="grid gap-4 p-4 sm:grid-cols-2 xl:grid-cols-3">
        <div className="space-y-1.5">
          <Label htmlFor="filtro-periodo">Período</Label>
          <Select
            value={String(filters.period)}
            onValueChange={(value) =>
              onChange({ ...filters, period: Number(value) as 7 | 30 | 90 })
            }
          >
            <SelectTrigger id="filtro-periodo" aria-label="Período do relatório">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PERIOD_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filtro-cliente">Cliente</Label>
          <Select
            value={filters.clientId}
            onValueChange={(value) => onChange({ ...filters, clientId: value })}
          >
            <SelectTrigger id="filtro-cliente" aria-label="Filtrar por cliente">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os clientes</SelectItem>
              {clientOptions.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="filtro-tecnico">Técnico</Label>
          <Select
            value={filters.technicianId}
            onValueChange={(value) => onChange({ ...filters, technicianId: value })}
          >
            <SelectTrigger id="filtro-tecnico" aria-label="Filtrar por técnico">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="todos">Todos os técnicos</SelectItem>
              {technicianOptions.map((option) => (
                <SelectItem key={option.id} value={option.id}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </CardContent>
    </Card>
  )
}

function ExportButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <Button variant="outline" size="sm" onClick={onClick}>
      <Download className="size-4" aria-hidden="true" />
      {label}
    </Button>
  )
}

function OperationReport({
  data,
  period,
  onExport,
}: {
  data: ReportsData
  period: number
  onExport: () => void
}) {
  const rows = data.operationRows
  const byStatus = useMemo(() => {
    const counts = new Map<string, number>()
    for (const row of rows) counts.set(row.status, (counts.get(row.status) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1])
  }, [rows])
  // Rosca de status reaproveitada do Painel: mesma cor por status (orderLifecycle).
  const statusChart = useMemo(
    () =>
      Object.entries(
        rows.reduce<Record<string, number>>((acc, row) => {
          acc[row.status] = (acc[row.status] ?? 0) + 1
          return acc
        }, {}),
      ).map(([label, value]) => ({ label: label as OrderStatus, value })),
    [rows],
  )

  return (
    <div className="space-y-4">
      <StatusDonut
        data={statusChart}
        title="OS por Status"
        description={`Distribuição das ${rows.length} OS no período (${periodLabelText(period)}).`}
      />
      <SectionCard
        title="Operação"
        description={`Ordens no período (${periodLabelText(period)}), por cliente e técnico selecionados.`}
        action={<ExportButton onClick={onExport} label="Exportar CSV" />}
      >
        <p className="mb-4 text-sm text-muted-foreground">
          {rows.length === 0
            ? 'Nenhuma OS no período selecionado.'
            : `${rows.length} OS no período. Maiores volumes: ${byStatus
                .slice(0, 3)
                .map(([status, count]) => `${status} (${count})`)
                .join(', ')}.`}
        </p>
        {rows.length === 0 ? (
          <EmptyState
            title="Sem ordens no período"
            description="Ajuste o período ou os filtros de cliente e técnico."
          />
        ) : (
          <div className="max-h-[26rem] overflow-auto rounded-lg border border-border">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>OS</TableHead>
                  <TableHead>Cliente</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Técnico</TableHead>
                  <TableHead>Abertura</TableHead>
                  <TableHead>Prazo</TableHead>
                  <TableHead>SLA</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.os}>
                    <TableCell className="font-medium">{row.os}</TableCell>
                    <TableCell>{row.cliente}</TableCell>
                    <TableCell>{row.tipo}</TableCell>
                    <TableCell>{row.status}</TableCell>
                    <TableCell>{row.tecnico}</TableCell>
                    <TableCell>{row.abertura}</TableCell>
                    <TableCell>{row.prazo}</TableCell>
                    <TableCell>{row.sla}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </SectionCard>
    </div>
  )
}

function TeamReport({
  data,
  period,
  onExport,
  teamChart,
}: {
  data: ReportsData
  period: number
  onExport: () => void
  teamChart: DashboardData['charts']['team']
}) {
  const rows = data.teamRows
  return (
    <SectionCard
      title="Equipe"
      description={`Produtividade, primeira visita e reincidência (${periodLabelText(period)}).`}
      action={<ExportButton onClick={onExport} label="Exportar CSV" />}
    >
      <div className="mb-4 grid gap-3 sm:grid-cols-2">
        <div className="rounded-lg border border-border bg-muted/35 p-4">
          <p className="text-sm font-medium text-muted-foreground">Resolvidas na 1ª visita (mês)</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-foreground">
            {data.firstVisit.rate}%
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {data.firstVisit.current} de {data.firstVisit.total} OS concluídas no mês
          </p>
        </div>
        <div className="rounded-lg border border-border bg-muted/35 p-4">
          <p className="text-sm font-medium text-muted-foreground">Reincidência 30 dias (mês)</p>
          <p className="mt-1 text-2xl font-bold tracking-tight text-foreground">
            {data.rework.current} OS
          </p>
          <p className="mt-1 text-xs text-muted-foreground">
            {data.rework.previous} no mês anterior
          </p>
        </div>
      </div>
      <div className="mb-4">
        <TeamChart data={teamChart} />
      </div>
      {rows.length === 0 ? (
        <EmptyState
          title="Sem produtividade no período"
          description="A tabela aparece quando houver OS no período com técnico atribuído."
        />
      ) : (
        <div className="max-h-[26rem] overflow-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Técnico</TableHead>
                <TableHead>Concluídas</TableHead>
                <TableHead>No prazo</TableHead>
                <TableHead>SLA</TableHead>
                <TableHead>1ª visita</TableHead>
                <TableHead>Reincidentes (30d)</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.tecnico}>
                  <TableCell className="font-medium">{row.tecnico}</TableCell>
                  <TableCell>{row.concluidas}</TableCell>
                  <TableCell>{row.noPrazo}</TableCell>
                  <TableCell>{row.slaPct}%</TableCell>
                  <TableCell>
                    {row.primeiraVisita} ({row.primeiraVisitaPct}%)
                  </TableCell>
                  <TableCell>{row.reincidentes}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </SectionCard>
  )
}

function RevenueReport({
  data,
  period,
  onExport,
  revenueChart,
}: {
  data: ReportsData
  period: number
  onExport: () => void
  revenueChart: DashboardData['charts']['revenue']
}) {
  const rows = data.revenueRows
  const total = rows.reduce((sum, row) => sum + parseMoney(row.valor), 0)
  return (
    <SectionCard
      title="Faturamento"
      description={`Receita de OS concluídas no período (${periodLabelText(period)}).`}
      action={<ExportButton onClick={onExport} label="Exportar CSV" />}
    >
      <p className="mb-4 text-sm text-muted-foreground">
        {rows.length === 0
          ? 'Nenhuma OS faturável no período.'
          : `${rows.length} OS no período · Total: ${formatCurrency(total)}`}
      </p>
      <div className="mb-4">
        <RevenueChart data={revenueChart} />
      </div>
      {rows.length === 0 ? (
        <EmptyState
          title="Sem faturamento no período"
          description="Os valores aparecem quando houver OS concluídas no intervalo."
        />
      ) : (
        <div className="max-h-[26rem] overflow-auto rounded-lg border border-border">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>OS</TableHead>
                <TableHead>Cliente</TableHead>
                <TableHead>Tipo</TableHead>
                <TableHead>Técnico</TableHead>
                <TableHead>Status</TableHead>
                <TableHead>Conclusão</TableHead>
                <TableHead className="text-right">Valor</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <TableRow key={row.os}>
                  <TableCell className="font-medium">{row.os}</TableCell>
                  <TableCell>{row.cliente}</TableCell>
                  <TableCell>{row.tipo}</TableCell>
                  <TableCell>{row.tecnico}</TableCell>
                  <TableCell>{row.status}</TableCell>
                  <TableCell>{row.conclusao}</TableCell>
                  <TableCell className="text-right">{row.valor}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}
    </SectionCard>
  )
}

function parseMoney(text: string): number {
  const digits = text
    .replace(/[^\d,.-]/g, '')
    .replace(/\./g, '')
    .replace(',', '.')
  const value = Number(digits)
  return Number.isNaN(value) ? 0 : value
}

export default function ReportsPage() {
  const { profile } = useProfile()
  const canSeeRevenue = profile === 'gestor' || profile === 'comercial'
  const [filters, setFilters] = useState<ReportFilters>({
    period: 30,
    clientId: 'todos',
    technicianId: 'todos',
  })
  const [data, setData] = useState<ReportsData | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [tab, setTab] = useState<TabKey>('operacao')

  useDocumentTitle(tab === 'equipe' ? 'Equipe' : tab === 'faturamento' ? 'Faturamento' : 'Operação')

  useEffect(() => {
    let cancelled = false
    setError(null)
    reportsService
      .load(filters)
      .then((result) => {
        if (!cancelled) setData(result)
      })
      .catch((err: unknown) => {
        if (!cancelled)
          setError(err instanceof Error ? err.message : 'Falha ao carregar os relatórios.')
      })
    return () => {
      cancelled = true
    }
  }, [filters])

  const clientOptions = data?.clientOptions ?? []
  const technicianOptions = data?.technicianOptions ?? []

  // Gráficos reaproveitados do Painel (src/components/reports/), alimentados
  // pelas mesmas linhas já filtradas dos relatórios — nenhum dado novo buscado.
  const teamChart = useMemo<DashboardData['charts']['team']>(
    () =>
      (data?.teamRows ?? []).map((row) => ({
        label: row.tecnico,
        concluded: row.concluidas,
        utilization: row.slaPct,
      })),
    [data?.teamRows],
  )
  const revenueChart = useMemo<DashboardData['charts']['revenue']>(() => {
    const rows = data?.revenueRows ?? []
    const buckets = new Map<string, number>()
    for (const row of rows) {
      if (row.conclusao === '—') continue
      const [, , year] = row.conclusao.split('/')
      const label = new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric' }).format(
        new Date(Number(year), 0, 1),
      )
      buckets.set(label, (buckets.get(label) ?? 0) + parseMoney(row.valor))
    }
    return [...buckets.entries()].map(([label, value]) => ({ label, value }))
  }, [data?.revenueRows])

  const exportCsv = (name: string, header: string[], rows: CsvValue[][]) => {
    downloadCsv(name, buildCsv(header, rows))
  }

  const exportOperation = () => {
    if (!data) return
    exportCsv(
      'relatorio-operacao.csv',
      ['OS', 'Cliente', 'Tipo', 'Status', 'Prioridade', 'Técnico', 'Abertura', 'Prazo', 'SLA'],
      data.operationRows.map((row: OperationRow) => [
        row.os,
        row.cliente,
        row.tipo,
        row.status,
        row.prioridade,
        row.tecnico,
        row.abertura,
        row.prazo,
        row.sla,
      ]),
    )
  }

  const exportTeam = () => {
    if (!data) return
    exportCsv(
      'relatorio-equipe.csv',
      [
        'Técnico',
        'Concluídas',
        'No prazo',
        'SLA (%)',
        'Primeira visita',
        'Primeira visita (%)',
        'Reincidentes 30 dias',
      ],
      data.teamRows.map((row: TeamRow) => [
        row.tecnico,
        row.concluidas,
        row.noPrazo,
        row.slaPct,
        row.primeiraVisita,
        row.primeiraVisitaPct,
        row.reincidentes,
      ]),
    )
  }

  const exportRevenue = () => {
    if (!data) return
    exportCsv(
      'relatorio-faturamento.csv',
      ['OS', 'Cliente', 'Tipo', 'Técnico', 'Status', 'Conclusão', 'Valor'],
      data.revenueRows.map((row: RevenueRow) => [
        row.os,
        row.cliente,
        row.tipo,
        row.tecnico,
        row.status,
        row.conclusao,
        row.valor,
      ]),
    )
  }

  return (
    <div className="space-y-6 motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300">
      <header className="space-y-1">
        <p className="font-display text-xs font-bold uppercase tracking-[0.16em] text-[#4D7C0F]">
          Relatórios
        </p>
        <h1 className="text-2xl font-bold tracking-tight text-foreground sm:text-3xl">
          Relatórios da Operação
        </h1>
        <p className="max-w-2xl text-sm leading-relaxed text-muted-foreground">
          Operação, Equipe e Faturamento com filtro de período, cliente e técnico — e exportação em
          CSV.
        </p>
      </header>

      <ReportFiltersBar
        filters={filters}
        onChange={setFilters}
        clientOptions={clientOptions}
        technicianOptions={technicianOptions}
      />

      <Tabs value={tab} onValueChange={(value) => setTab(value as TabKey)}>
        <TabsList aria-label="Escolher relatório">
          <TabsTrigger value="operacao">Operação</TabsTrigger>
          <TabsTrigger value="equipe">Equipe</TabsTrigger>
          {canSeeRevenue && <TabsTrigger value="faturamento">Faturamento</TabsTrigger>}
        </TabsList>
      </Tabs>

      {error && (
        <SectionCard title="Não foi possível carregar" description={error}>
          <p className="text-sm text-muted-foreground">Verifique a conexão e tente novamente.</p>
        </SectionCard>
      )}

      {!data && !error && (
        <div
          className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground"
          role="status"
        >
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Carregando relatórios…
        </div>
      )}

      {data && !error && (
        <>
          {tab === 'operacao' && (
            <OperationReport data={data} period={filters.period} onExport={exportOperation} />
          )}
          {tab === 'equipe' && (
            <TeamReport
              data={data}
              period={filters.period}
              onExport={exportTeam}
              teamChart={teamChart}
            />
          )}
          {tab === 'faturamento' && canSeeRevenue && (
            <RevenueReport
              data={data}
              period={filters.period}
              onExport={exportRevenue}
              revenueChart={revenueChart}
            />
          )}
        </>
      )}
    </div>
  )
}
