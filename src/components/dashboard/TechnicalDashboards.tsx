import { useNavigate } from 'react-router-dom'
import {
  CircleCheckBig,
  ClipboardList,
  Info,
  LockKeyhole,
  Mail,
  ShieldCheck,
  Wrench,
} from 'lucide-react'

import {
  DashboardIntro,
  EmptyState,
  KpiGrid,
  SectionCard,
} from '@/components/dashboard/DashboardPrimitives'
import { AgendaTimeline } from '@/components/dashboard/ListWidgets'
import {
  OrderCard,
  QueueList,
  ReassignDialog,
  nextStatus,
  nextStatusLabel,
  type DashboardActions,
} from '@/components/dashboard/OrderWidgets'
import { Button } from '@/components/ui/button'
import { PartnerOffersPanel } from '@/components/partner/PartnerOffers'
import type { DashboardData, DashboardOrder } from '@/services/dashboardService'
import type { SimulatedUser } from '@/services/sessionService'

export function LeaderDashboard({
  data,
  user,
  actions,
}: {
  data: DashboardData
  user: SimulatedUser
  actions: DashboardActions
}) {
  const navigate = useNavigate()
  const reviewQueue = data.orders.filter(
    (order) => order.status === 'Concluída' && order.validationPending,
  )
  const hasEmailAcceptance = (orderId: string) =>
    reviewQueue.some((order) => order.id === orderId && order.emailAcceptancePending === true)

  return (
    <div className="space-y-6">
      <DashboardIntro
        eyebrow="Operação Técnica"
        title={`Equipe em campo, ${user.name.split(' ')[0]}`}
        description="Priorize a fila, distribua a carga e acompanhe cada atendimento do dia."
        aside={
          <span className="flex size-12 items-center justify-center rounded-xl bg-primary/20 text-primary-foreground">
            <Wrench className="size-6" aria-hidden="true" />
          </span>
        }
      />
      <KpiGrid metrics={data.kpis} />

      {/* Fila de conferência do Líder Técnico (OS "Concluída" não validada):
          relatório, laudos e aceite de cada OS lado a lado no diálogo; aceite
          por e-mail = RISCO MAIOR. */}
      <SectionCard
        title="Aguardando conferência"
        description="OS concluídas aguardando a sua conferência de relatório, laudos e aceite."
        action={
          reviewQueue.length > 0 ? (
            <span className="rounded-full bg-[#E0A100]/15 px-2.5 py-1 text-xs font-bold text-[#7A5800]">
              {reviewQueue.length} aguardando
            </span>
          ) : undefined
        }
      >
        {reviewQueue.length === 0 ? (
          <EmptyState
            title="Nada aguardando conferência agora"
            description="Quando um técnico concluir a execução, a OS aparece aqui."
          />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {reviewQueue.map((order) => (
              <div key={order.id} className="space-y-2">
                {hasEmailAcceptance(order.id) && (
                  <p
                    role="alert"
                    className="flex items-center gap-1.5 rounded-lg border border-[#C62828]/30 bg-[#C62828]/[0.08] px-3 py-2 text-xs font-bold text-[#B32222]"
                  >
                    <Mail className="size-4 shrink-0" aria-hidden="true" />
                    RISCO MAIOR: aceite colhido por e-mail — exige aprovação do Líder.
                  </p>
                )}
                <OrderCard
                  order={order}
                  actions={
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => navigate(`/ordens?order=${order.id}`)}
                    >
                      <ClipboardList className="mr-1.5 size-4" aria-hidden="true" />
                      Abrir conferência
                    </Button>
                  }
                />
              </div>
            ))}
          </div>
        )}
      </SectionCard>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.1fr)_minmax(20rem,0.9fr)]">
        <SectionCard title="Fila da Equipe" description="Ordenada por atraso, criticidade e prazo.">
          <QueueList orders={data.orders} actions={actions} />
        </SectionCard>
        <AgendaTimeline items={data.schedule} />
      </div>
      <SectionCard
        title="Validações Pendentes"
        description="Execuções registradas por parceiros e aguardando aceite técnico."
      >
        {data.validationOrders.length === 0 ? (
          <EmptyState
            title="Nenhuma validação pendente"
            description="Tudo em dia por aqui. Bom trabalho!"
          />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {data.validationOrders.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                actions={
                  <Button
                    type="button"
                    size="sm"
                    onClick={() => void actions.onApproveExecution(order.id)}
                    disabled={actions.busyOrderId === order.id}
                  >
                    <CircleCheckBig className="mr-1.5 size-4" aria-hidden="true" />
                    Aprovar execução
                  </Button>
                }
              />
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  )
}

function TechnicianOrderActions({
  order,
  actions,
}: {
  order: DashboardOrder
  actions: DashboardActions
}) {
  const status = nextStatus(order)
  // O técnico só INICIA a execução ("a caminho" → "em execução") — quem encerra
  // e conclui é o Líder Técnico/Gestor, na conferência dos entregáveis.
  const actionable = status === 'Em execução'
  if (!actionable || !status) return null
  return (
    <Button
      type="button"
      size="sm"
      onClick={() => void actions.onUpdateStatus(order.id, status)}
      disabled={actions.busyOrderId === order.id}
    >
      {nextStatusLabel(order)}
    </Button>
  )
}

export function TechnicianDashboard({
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
        eyebrow="Meu Dia"
        title={`Bom trabalho, ${user.name.split(' ')[0]}`}
        description="Sua agenda e suas ordens, organizadas para um dia de campo mais produtivo."
        aside={
          <span className="flex size-12 items-center justify-center rounded-xl bg-primary/20 text-primary-foreground">
            <Wrench className="size-6" aria-hidden="true" />
          </span>
        }
      />
      <KpiGrid metrics={data.kpis} />
      <AgendaTimeline
        items={data.schedule}
        title="Minha Agenda de Hoje"
        description="Seus atendimentos programados para hoje."
      />
      <SectionCard
        title="Minhas Ordens de Serviço"
        description="Acompanhe prazos e atualize a execução em campo."
      >
        {data.orders.length === 0 ? (
          <EmptyState
            title="Nada pendente por aqui. Bom trabalho!"
            description="Você não possui ordens ativas neste momento."
          />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {data.orders.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                actions={<TechnicianOrderActions order={order} actions={actions} />}
              />
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  )
}

export function PartnerDashboard({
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
      <div
        role="note"
        className="flex items-start gap-3 rounded-xl border border-[#6B6B6B]/25 bg-[#6B6B6B]/[0.08] p-4 text-[#111311]"
      >
        <Info className="mt-0.5 size-5 shrink-0" aria-hidden="true" />
        <div>
          <p className="font-semibold">Você está acessando como Parceiro Externo.</p>
          <p className="mt-1 text-sm">Algumas informações não estão disponíveis.</p>
        </div>
      </div>
      <DashboardIntro
        eyebrow="Área do Parceiro"
        title={`Olá, ${user.name.split(' ')[0]}`}
        description="Consulte as ordens designadas e registre a execução para validação da equipe Condutiva."
        aside={
          <span className="flex size-12 items-center justify-center rounded-xl bg-[#6B6B6B]/10 text-[#4F4F4F]">
            <LockKeyhole className="size-6" aria-hidden="true" />
          </span>
        }
      />
      <SectionCard
        title="Ofertas e pagamentos"
        description="Responda às ofertas do Líder Técnico e acompanhe os valores validados."
      >
        <PartnerOffersPanel />
      </SectionCard>
      <SectionCard
        title="Ordens Designadas a Mim"
        description="Visão restrita aos dados necessários para a execução."
      >
        {data.orders.length === 0 ? (
          <EmptyState
            title="Nenhuma ordem designada"
            description="Novas ordens aparecerão aqui quando forem atribuídas a você."
          />
        ) : (
          <div className="grid gap-3 lg:grid-cols-2">
            {data.orders.map((order) => (
              <OrderCard
                key={order.id}
                order={order}
                actions={
                  order.status !== 'Concluída' ? (
                    <Button
                      type="button"
                      size="sm"
                      onClick={() => void actions.onRegisterExecution(order.id)}
                      disabled={actions.busyOrderId === order.id}
                    >
                      <ShieldCheck className="mr-1.5 size-4" aria-hidden="true" />
                      Registrar Execução
                    </Button>
                  ) : undefined
                }
              />
            ))}
          </div>
        )}
      </SectionCard>
      {data.leaderContact && (
        <SectionCard
          title="Contato do Responsável"
          description="Fale com a liderança técnica em caso de dúvidas sobre a execução."
        >
          <div className="flex flex-col gap-4 rounded-xl border border-border bg-muted/25 p-4 sm:flex-row sm:items-center">
            <span className="flex size-11 items-center justify-center rounded-full bg-primary/20 font-bold text-primary-foreground">
              {data.leaderContact.initials}
            </span>
            <div className="flex-1">
              <p className="font-semibold text-foreground">{data.leaderContact.name}</p>
              <p className="text-sm text-muted-foreground">
                Líder Técnico · {data.leaderContact.region}
              </p>
            </div>
            <a
              href={`mailto:${data.leaderContact.email}`}
              className="inline-flex min-h-10 items-center justify-center gap-2 rounded-md border border-border bg-card px-4 text-sm font-semibold text-foreground hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
            >
              <Mail className="size-4" aria-hidden="true" />
              {data.leaderContact.email}
            </a>
          </div>
        </SectionCard>
      )}
    </div>
  )
}
