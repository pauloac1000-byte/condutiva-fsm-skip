import { useEffect, useState } from 'react'
import { Navigate } from 'react-router-dom'

import { CommercialDashboard } from '@/components/dashboard/CommercialDashboard'
import { DashboardSkeleton } from '@/components/dashboard/DashboardPrimitives'
import { ManagerDashboard } from '@/components/dashboard/ManagerDashboard'
import {
  LeaderDashboard,
  PartnerDashboard,
  TechnicianDashboard,
} from '@/components/dashboard/TechnicalDashboards'
import type { DashboardActions } from '@/components/dashboard/OrderWidgets'
import { useProfile } from '@/contexts/ProfileContext'
import { useToast } from '@/hooks/use-toast'
import { alertService } from '@/services/alertService'
import { dashboardService, type DashboardData } from '@/services/dashboardService'
import { orderService, type OrderStatus, type Priority } from '@/services/orderService'
import { ensureDemoPartnerNetwork } from '@/services/partnerNetworkService'
import { ensureDemoReviewOrders } from '@/services/reviewService'

interface IndexProps {
  dataVersion: number
  onDataChanged: () => void
}

export default function Index({ dataVersion, onDataChanged }: IndexProps) {
  const { profile, user, period, loading: profileLoading } = useProfile()
  const { toast } = useToast()
  const [data, setData] = useState<DashboardData | null>(null)
  const [loading, setLoading] = useState(true)
  const [busyOrderId, setBusyOrderId] = useState<string | null>(null)

  useEffect(() => {
    document.title = 'Painel | Condutiva FSM'
  }, [])

  // Semeia a fila de conferência e a rede de parceiros de demonstração
  // (idempotentes), antes do dashboard.
  useEffect(() => {
    ensureDemoReviewOrders()
    ensureDemoPartnerNetwork()
  }, [])

  useEffect(() => {
    if (!user || profileLoading) return
    let active = true
    if (!data || data.role !== profile) setLoading(true)
    dashboardService
      .getDashboard(profile, period, user)
      .then((result) => {
        if (active) setData(result)
      })
      .catch(() => {
        toast({
          title: 'Não foi possível carregar o Painel.',
          description: 'Tente novamente em instantes.',
          variant: 'destructive',
        })
      })
      .finally(() => {
        if (active) setLoading(false)
      })
    return () => {
      active = false
    }
  }, [profile, period, user, profileLoading, dataVersion, toast])

  async function runOrderMutation(
    orderId: string,
    operation: () => Promise<unknown>,
    successMessage: string,
  ) {
    setBusyOrderId(orderId)
    try {
      await operation()
      toast({ title: successMessage })
      onDataChanged()
    } catch {
      toast({
        title: 'Não foi possível atualizar a ordem.',
        description: 'Tente novamente em instantes.',
        variant: 'destructive',
      })
    } finally {
      setBusyOrderId(null)
    }
  }

  const author = user?.name ?? 'Usuário simulado'
  const actions: DashboardActions = {
    busyOrderId,
    onUpdateStatus: async (orderId: string, status: OrderStatus) =>
      runOrderMutation(
        orderId,
        () => orderService.updateStatus(orderId, status, author),
        `${orderId} avançou para ${status}.`,
      ),
    onReassign: async (orderId: string, technicianId: string, technicianName: string) =>
      runOrderMutation(
        orderId,
        () => orderService.reassign(orderId, technicianId, technicianName, author),
        `${orderId} foi reatribuída para ${technicianName}.`,
      ),
    onUpdatePriority: async (orderId: string, priority: Priority) =>
      runOrderMutation(
        orderId,
        () => orderService.updatePriority(orderId, priority, author),
        `Prioridade de ${orderId} alterada para ${priority}.`,
      ),
    onRegisterExecution: async (orderId: string) =>
      runOrderMutation(
        orderId,
        () => orderService.registerExecution(orderId, author),
        'Execução registrada e enviada para validação.',
      ),
    onApproveExecution: async (orderId: string) =>
      runOrderMutation(
        orderId,
        () => orderService.approveExecution(orderId, author),
        `Execução de ${orderId} aprovada.`,
      ),
    onMarkAlert: async (alertId: string) => {
      try {
        await alertService.markAsRead(alertId)
        toast({ title: 'Alerta marcado como lido.' })
        onDataChanged()
      } catch {
        toast({ title: 'Não foi possível atualizar o alerta.', variant: 'destructive' })
      }
    },
  }

  // Técnico e Parceiro entram em "Minhas OS de hoje" (início no celular),
  // antes do skeleton do Painel — gestor/líder/comercial seguem no Painel.
  if (profile === 'tecnico' || profile === 'parceiro') {
    return <Navigate to="/minhas-os-hoje" replace />
  }

  if (profileLoading || loading || !data || !user || data.role !== profile)
    return <DashboardSkeleton />

  let dashboard
  if (profile === 'gestor')
    dashboard = <ManagerDashboard data={data} user={user} period={period} actions={actions} />
  else if (profile === 'lider')
    dashboard = <LeaderDashboard data={data} user={user} actions={actions} />
  else if (profile === 'comercial')
    dashboard = <CommercialDashboard data={data} user={user} onDataChanged={onDataChanged} />
  else if (profile === 'tecnico')
    dashboard = <TechnicianDashboard data={data} user={user} actions={actions} />
  else dashboard = <PartnerDashboard data={data} user={user} actions={actions} />

  return (
    <div className="motion-safe:animate-in motion-safe:fade-in motion-safe:duration-300">
      {dashboard}
    </div>
  )
}
