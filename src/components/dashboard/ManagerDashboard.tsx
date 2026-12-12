import { CalendarRange } from 'lucide-react'

import { PanelCards } from '@/components/reports/PanelCards'
import { DashboardIntro } from '@/components/dashboard/DashboardPrimitives'
import { ActivityFeed, OperationalAlerts } from '@/components/dashboard/ListWidgets'
import { AttentionTable, type DashboardActions } from '@/components/dashboard/OrderWidgets'
import type { DashboardData } from '@/services/dashboardService'
import type { SimulatedUser } from '@/services/sessionService'

function greeting(): string {
  const hour = new Date().getHours()
  if (hour < 12) return 'Bom dia'
  if (hour < 18) return 'Boa tarde'
  return 'Boa noite'
}

/**
 * Painel do Gestor (enxuto): 4 cartões — OS abertas, SLA no prazo, resolvidas
 * na primeira visita e reincidência em 30 dias — mais os alertas operacionais
 * e a tabela de atenção. Os gráficos foram reservados para o módulo de
 * Relatórios (src/components/reports/).
 */
export function ManagerDashboard({
  data,
  user,
  actions,
}: {
  data: DashboardData
  user: SimulatedUser
  actions: DashboardActions
}) {
  return (
    <div className="space-y-6">
      <DashboardIntro
        eyebrow="Visão Geral da Operação"
        title={`${greeting()}, ${user.name.split(' ')[0]}`}
        description="Os quatro números que resumem a operação, os alertas do dia e as ordens que pedem atenção."
        aside={
          <div className="flex shrink-0 items-center gap-3 rounded-xl border border-border bg-card/85 px-4 py-3 shadow-sm">
            <span className="flex size-9 items-center justify-center rounded-lg bg-primary/15 text-primary-foreground">
              <CalendarRange className="size-5" aria-hidden="true" />
            </span>
            <span>
              <strong className="block text-sm">Painel enxuto</strong>
              <span className="text-xs text-muted-foreground">
                os gráficos ficam no módulo de Relatórios
              </span>
            </span>
          </div>
        }
      />
      <PanelCards />
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.6fr)_minmax(20rem,0.8fr)]">
        <AttentionTable orders={data.attentionOrders} actions={actions} />
        <div className="space-y-5">
          <OperationalAlerts alerts={data.alerts} onMarkRead={actions.onMarkAlert} />
          <ActivityFeed activities={data.activities} />
        </div>
      </div>
    </div>
  )
}
