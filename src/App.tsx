import { useCallback, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

import Layout from '@/components/Layout'
import { Toaster } from '@/components/ui/toaster'
import { ProfileProvider, useProfile } from '@/contexts/ProfileContext'
import { agendaService } from '@/services/agendaService'
import { clientService } from '@/services/clientService'
import { ensureDemoPartnerNetwork } from '@/services/partnerNetworkService'
import { ensureDemoReviewOrders } from '@/services/reviewService'
import { Login } from '@/pages/Login'
import NotFound from '@/pages/NotFound'
import Index from '@/pages/Index'
import OrdersPage from '@/pages/Orders'
import ClientsPage from '@/pages/Clients'
import NewOrder from '@/pages/NewOrder'
import ContractsPage from '@/pages/Contracts'
import { AssetsPage } from '@/pages/Assets'
import { AssetDetailPage } from '@/pages/AssetDetail'
import { InventoryPage } from '@/pages/Inventory'
import AgendaPage from '@/pages/AgendaBoard'
import { ServiceCatalogPage } from '@/pages/ServiceCatalog'
import PartnerNetworkPage from '@/pages/PartnerNetworkPage'

function AuthenticatedApp() {
  // Versão dos alertas: sobe quando algo muda (marcar como lida, novo alerta)
  // e o sino do cabeçalho recarrega sem depender de troca de rota.
  const [alertsVersion, setAlertsVersion] = useState(0)
  const onAlertsChanged = useCallback(() => setAlertsVersion((v) => v + 1), [])

  return (
    <BrowserRouter>
      <Layout alertsVersion={alertsVersion} onAlertsChanged={onAlertsChanged}>
        <Routes>
          <Route path="/" element={<Index />} />
          <Route path="/ordens" element={<OrdersPage />} />
          <Route path="/ordens/nova" element={<NewOrder />} />
          <Route path="/clientes" element={<ClientsPage />} />
          <Route path="/clientes/novo" element={<ClientsPage />} />
          <Route path="/contratos" element={<ContractsPage />} />
          <Route path="/ativos" element={<AssetsPage />} />
          <Route path="/ativos/:id" element={<AssetDetailPage />} />
          <Route path="/estoque" element={<InventoryPage />} />
          <Route path="/agenda" element={<AgendaPage />} />
          <Route path="/catalogo-servicos" element={<ServiceCatalogPage />} />
          <Route path="/rede-parceiros" element={<PartnerNetworkPage />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  )
}

function AppRoutes() {
  const { authenticated, loading } = useProfile()

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F5F7EF]" role="status">
        <span className="sr-only">Carregando sua sessão…</span>
        <div className="size-8 animate-spin rounded-full border-2 border-[#B9D232] border-t-transparent" />
      </div>
    )
  }

  if (!authenticated) {
    return (
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login />} />
          <Route path="*" element={<Navigate to="/login" replace />} />
        </Routes>
      </BrowserRouter>
    )
  }

  return <AuthenticatedApp />
}

export default function App() {
  // Inicializações de dados de demonstração (mesmas de antes, fora do login).
  agendaService.seedDemoData()
  clientService.seedDemoClients()
  ensureDemoPartnerNetwork()
  ensureDemoReviewOrders()

  return (
    <ProfileProvider>
      <AppRoutes />
    </ProfileProvider>
  )
}
