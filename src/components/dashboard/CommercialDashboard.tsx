import { useEffect, useState } from 'react'
import { BriefcaseBusiness } from 'lucide-react'

import { FunnelChart, SegmentDonut } from '@/components/dashboard/DashboardCharts'
import { DashboardIntro, KpiGrid } from '@/components/dashboard/DashboardPrimitives'
import { ProposalTable } from '@/components/dashboard/ListWidgets'
import { QueueList } from '@/components/dashboard/OrderWidgets'
import { useToast } from '@/hooks/use-toast'
import { PermissionDeniedError } from '@/services/accessControl'
import type { DashboardData } from '@/services/dashboardService'
import { orderService } from '@/services/orderService'
import type { SimulatedUser } from '@/services/sessionService'

export function CommercialDashboard({
  data,
  user,
  onDataChanged,
}: {
  data: DashboardData
  user: SimulatedUser
  onDataChanged: () => void
}) {
  const { toast } = useToast()
  const [busyProposalId, setBusyProposalId] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Painel Comercial | Condutiva FSM'
  }, [])

  async function handleOpenOrder(proposalId: string) {
    setBusyProposalId(proposalId)
    try {
      await orderService.createFromProposal(proposalId, user.name)
      toast({ title: 'OS aberta a partir da proposta.' })
      onDataChanged()
    } catch (error) {
      const denied = error instanceof PermissionDeniedError
      toast({
        title: denied
          ? 'Você não tem permissão para abrir OS a partir de propostas.'
          : 'Não foi possível abrir a OS.',
        description: denied
          ? 'Apenas o Comercial pode abrir OS das próprias propostas.'
          : undefined,
        variant: 'destructive',
      })
    } finally {
      setBusyProposalId(null)
    }
  }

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
      <QueueList orders={data.orders} actions={undefined} />
      <ProposalTable
        proposals={data.proposals}
        onOpenOrder={handleOpenOrder}
        busyProposalId={busyProposalId}
      />
    </div>
  )
}
