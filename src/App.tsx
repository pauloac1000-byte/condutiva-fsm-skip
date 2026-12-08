import { useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

import { AppHeader } from '@/components/AppHeader'
import { Layout } from '@/components/Layout'
import { Sidebar } from '@/components/Sidebar'
import { Toaster } from '@/components/ui/toaster'
import { ProfileProvider, useProfile } from '@/contexts/ProfileContext'
import { agendaService } from '@/services/agendaService'
import { clientService } from '@/services/clientService'
import { ensureDemoPartnerNetwork } from '@/services/partnerNetworkService'
import { ensureDemoReviewOrders } from '@/services/reviewService'
import { Login } from '@/pages/Login'
import { NotFound } from '@/pages/NotFound'
import { Index } from '@/pages/Index'
import { OrdersPage } from '@/pages/Orders'
import { ClientsPage } from '@/pages/Clients'
import { NewOrder } from '@/pages/NewOrder'
import { ContractsPage } from '@/pages/Contracts'
import { AssetsPage } from '@/pages/Assets'
import { AssetDetailPage } from '@/pages/AssetDetail'
import { InventoryPage } from '@/pages/Inventory'
import { AgendaPage } from '@/pages/AgendaBoard'
import { ServiceCatalogPage } from '@/pages/ServiceCatalog'
import { PartnerNetworkPage } from '@/pages/PartnerNetworkPage'

function AuthenticatedApp() {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  return (
    <BrowserRouter>
      <Layout>
        <Sidebar mobileOpen={mobileMenuOpen} onMobileClose={() => setMobileMenuOpen(false)} />
        <div className="flex min-w-0 flex-1 flex-col">
          <AppHeader onMenuClick={() => setMobileMenuOpen(true)} />
          <main className="flex-1 p-4 md:p-6">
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
          </main>
        </div>
      </Layout>
      <Toaster />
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
