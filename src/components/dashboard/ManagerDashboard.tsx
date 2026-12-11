import { CalendarRange } from 'lucide-react'

import {
  FlowChart,
  RevenueChart,
  ServiceTypeChart,
  StatusDonut,
  TeamChart,
} from '@/components/dashboard/DashboardCharts'
import { DashboardIntro, KpiGrid } from '@/components/dashboard/DashboardPrimitives'
import { ActivityFeed, OperationalAlerts } from '@/components/dashboard/ListWidgets'
import { AttentionTable, type DashboardActions } from '@/components/dashboard/OrderWidgets'
import { ManagerIndicatorsSection } from '@/components/dashboard/ManagerIndicatorsSection'
import type { DashboardData } from '@/services/dashboardService'
import type { SimulatedUser } from '@/services/sessionService'

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return 'Bom dia'
  if (hour < 18) return 'Boa tarde'
  return 'Boa noite'
}

export function ManagerDashboard({
  data,
  user,
  period,
  actions,
}: {
  data: DashboardData
  user: SimulatedUser
  period: number
  actions: DashboardActions
}) {
  return (
    <div className="space-y-6">
      <DashboardIntro
        eyebrow="Visão Geral da Operação"
        title={`${greeting()}, ${user.name.split(' ')[0]}`}
        description="Ordens de serviço, equipe e receita em um só lugar. Acompanhe os pontos de atenção e tome decisões com dados atualizados."
        aside={
          <div className="flex shrink-0 items-center gap-3 rounded-xl border border-border bg-card/85 px-4 py-3 shadow-sm">
            <span className="flex size-9 items-center justify-center rounded-lg bg-primary/15 text-primary-foreground">
              <CalendarRange className="size-5" aria-hidden="true" />
            </span>
            <span>
              <strong className="block text-sm">Últimos {period} dias</strong>
              <span className="text-xs text-muted-foreground">comparado ao período anterior</span>
            </span>
          </div>
        }
      />
      <KpiGrid metrics={data.kpis} />
      <ManagerIndicatorsSection />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(20rem,0.8fr)]">
        <div className="space-y-5">
          <FlowChart data={data.charts.flow} />
          <div className="grid gap-5 lg:grid-cols-2">
            <ServiceTypeChart data={data.charts.serviceTypes} />
            <RevenueChart data={data.charts.revenue} />
          </div>
          <TeamChart data={data.charts.team} />
        </div>
        <div className="space-y-5">
          <StatusDonut data={data.charts.status} />
          <OperationalAlerts alerts={data.alerts} onMarkRead={actions.onMarkAlert} />
          <ActivityFeed activities={data.activities} />
        </div>
      </div>
      <AttentionTable orders={data.attentionOrders} actions={actions} />
    </div>
  )
}
