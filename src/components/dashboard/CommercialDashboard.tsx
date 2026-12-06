import { BriefcaseBusiness } from 'lucide-react'

import { FunnelChart, SegmentDonut } from '@/components/dashboard/DashboardCharts'
import { DashboardIntro, KpiGrid } from '@/components/dashboard/DashboardPrimitives'
import { ProposalTable } from '@/components/dashboard/ListWidgets'
import type { DashboardData } from '@/services/dashboardService'
import type { SimulatedUser } from '@/services/sessionService'

export function CommercialDashboard({ data, user }: { data: DashboardData; user: SimulatedUser }) {
  return (
    <div className="space-y-6">
      <DashboardIntro
        eyebrow="Comercial & Clientes"
        title={`Olá, ${user.name.split(' ')[0]}. Vamos avançar o funil?`}
        description="Acompanhe oportunidades, potencial de receita e a composição da carteira comercial."
        aside={
          <span className="flex size-12 items-center justify-center rounded-xl bg-primary/20 text-primary-foreground">
            <BriefcaseBusiness className="size-6" aria-hidden="true" />
          </span>
        }
      />
      <KpiGrid metrics={data.kpis} />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.15fr)_minmax(20rem,0.85fr)]">
        <FunnelChart data={data.charts.funnel} />
        <SegmentDonut data={data.charts.segments} />
      </div>
      <ProposalTable proposals={data.proposals} />
    </div>
  )
}
