import { useCallback, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

import Layout from '@/components/Layout'
import { PinSetupGate } from '@/components/PinSetupGate'
import { Toaster } from '@/components/ui/toaster'
import { ProfileProvider, useProfile } from '@/contexts/ProfileContext'
import { Login } from '@/pages/Login'
import { UnlockScreen } from '@/pages/UnlockScreen'
import { shouldShowUnlockScreen } from '@/services/lockSession'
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
  // Versão dos dados do painel: sobe junto com os alertas quando algo muda,
  // para que as telas recarreguem sem troca de rota.
  const [dataVersion, setDataVersion] = useState(0)
  const onDataChanged = useCallback(() => {
    setDataVersion((v) => v + 1)
    setAlertsVersion((v) => v + 1)
  }, [])

  return (
    <BrowserRouter>
      <Layout alertsVersion={alertsVersion} onAlertsChanged={onAlertsChanged}>
        <Routes>
          <Route
            path="/"
            element={<Index dataVersion={dataVersion} onDataChanged={onDataChanged} />}
          />
          <Route path="/ordens" element={<OrdersPage />} />
          <Route path="/ordens/nova" element={<NewOrder />} />
          <Route path="/clientes" element={<ClientsPage />} />
          <Route path="/clientes/novo" element={<ClientsPage />} />
          <Route path="/contratos" element={<ContractsPage dataVersion={dataVersion} />} />
          <Route path="/ativos" element={<AssetsPage />} />
          <Route path="/ativos/:id" element={<AssetDetailPage />} />
          <Route path="/estoque" element={<InventoryPage />} />
          <Route path="/agenda" element={<AgendaPage />} />
          <Route path="/catalogo-servicos" element={<ServiceCatalogPage />} />
          <Route path="/rede-parceiros" element={<PartnerNetworkPage />} />
          {/* Dentro do app autenticado não existe tela de login: depois de criar
              o PIN (ou abrir em /login já logado), /login volta ao Painel —
              antes caía na página 404. */}
          <Route path="/login" element={<Navigate to="/" replace />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  )
}

function AppRoutes() {
  const { authenticated, loading, pinGate } = useProfile()

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F5F7EF]" role="status">
        <span className="sr-only">Carregando sua sessão…</span>
        <div className="size-8 animate-spin rounded-full border-2 border-[#B9D232] border-t-transparent" />
      </div>
    )
  }

  if (pinGate || (!authenticated && shouldShowUnlockScreen())) {
    // Portão de PIN: sessão guardada aberta com dados do aparelho (pinGate) ou
    // app bloqueado pelo "Sair" — tela "Destravar com PIN", nunca o
    // e-mail/senha, que não funciona offline.
    return (
      <BrowserRouter>
        <UnlockScreen />
      </BrowserRouter>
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
  return (
    <ProfileProvider>
      <AppRoutes />
      <PinSetupGate />
    </ProfileProvider>
  )
}
