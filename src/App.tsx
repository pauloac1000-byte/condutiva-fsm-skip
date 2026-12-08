import { useCallback, useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

import logo from '@/assets/logo-condutiva-fsm-d909b.png'
import Layout from '@/components/Layout'
import { ProfileProvider } from '@/contexts/ProfileContext'
import ClientsPage from '@/pages/Clients'
import Index from '@/pages/Index'
import NewOrder from '@/pages/NewOrder'
import { AssetsPage } from '@/pages/Assets'
import { AssetDetailPage } from '@/pages/AssetDetail'
import { ServiceCatalogPage } from '@/pages/ServiceCatalog'
import ContractsPage from '@/pages/Contracts'
import OrdersPage from '@/pages/Orders'
import AgendaPage from '@/pages/AgendaBoard'
import { InventoryPage } from '@/pages/Inventory'
import PartnerNetworkPage from '@/pages/PartnerNetworkPage'

export default function App() {
  const [dataVersion, setDataVersion] = useState(0)
  const refreshData = useCallback(() => setDataVersion((version) => version + 1), [])

  useEffect(() => {
    document.documentElement.lang = 'pt-BR'
    let icon = document.querySelector<HTMLLinkElement>('link[rel="icon"]')
    if (!icon) {
      icon = document.createElement('link')
      icon.rel = 'icon'
      document.head.append(icon)
    }
    icon.type = 'image/png'
    icon.href = logo
  }, [])

  return (
    <ProfileProvider>
      <BrowserRouter>
        <Routes>
          <Route
            path="/"
            element={
              <Layout alertsVersion={dataVersion} onAlertsChanged={refreshData}>
                <Index dataVersion={dataVersion} onDataChanged={refreshData} />
              </Layout>
            }
          />
          <Route
            path="/clientes"
            element={
              <Layout alertsVersion={dataVersion} onAlertsChanged={refreshData}>
                <ClientsPage onDataChanged={refreshData} />
              </Layout>
            }
          />
          <Route
            path="/ativos"
            element={
              <Layout alertsVersion={dataVersion} onAlertsChanged={refreshData}>
                <AssetsPage />
              </Layout>
            }
          />
          <Route
            path="/ativos/:id"
            element={
              <Layout alertsVersion={dataVersion} onAlertsChanged={refreshData}>
                <AssetDetailPage />
              </Layout>
            }
          />
          <Route
            path="/contratos"
            element={
              <Layout alertsVersion={dataVersion} onAlertsChanged={refreshData}>
                <ContractsPage dataVersion={dataVersion} />
              </Layout>
            }
          />
          <Route
            path="/servicos"
            element={
              <Layout alertsVersion={dataVersion} onAlertsChanged={refreshData}>
                <ServiceCatalogPage />
              </Layout>
            }
          />
          <Route
            path="/ordens/nova"
            element={
              <Layout alertsVersion={dataVersion} onAlertsChanged={refreshData}>
                <NewOrder />
              </Layout>
            }
          />
          <Route
            path="/os"
            element={
              <Layout alertsVersion={dataVersion} onAlertsChanged={refreshData}>
                <OrdersPage />
              </Layout>
            }
          />
          <Route
            path="/agenda"
            element={
              <Layout alertsVersion={dataVersion} onAlertsChanged={refreshData}>
                <AgendaPage />
              </Layout>
            }
          />
          <Route
            path="/estoque"
            element={
              <Layout alertsVersion={dataVersion} onAlertsChanged={refreshData}>
                <InventoryPage />
              </Layout>
            }
          />
          <Route
            path="/rede-parceiros"
            element={
              <Layout alertsVersion={dataVersion} onAlertsChanged={refreshData}>
                <PartnerNetworkPage />
              </Layout>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </BrowserRouter>
    </ProfileProvider>
  )
}
