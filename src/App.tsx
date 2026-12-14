import { useCallback, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom'

import Layout from '@/components/Layout'
import { RouteErrorBoundary } from '@/components/RouteErrorBoundary'
import { Toaster } from '@/components/ui/toaster'
import { ProfileProvider, useProfile } from '@/contexts/ProfileContext'
import { Login } from '@/pages/Login'
import { MeuPerfilPin } from '@/pages/MeuPerfilPin'
import { ResetPassword } from '@/pages/ResetPassword'
import { UnlockScreen } from '@/pages/UnlockScreen'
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
import UsuariosPage from '@/pages/Usuarios'
import ReportsPage from '@/pages/Reports'
import ConfiguracoesPage from '@/pages/Configuracoes'
import { RequireProfile } from '@/components/RequireProfile'
import { MyTodayOrders } from '@/pages/MyTodayOrders'
import AjudaPage from '@/pages/Ajuda'

/** Rota /meu-perfil: passa o papel efetivo (demo incluído) à seção de PIN. */
function MeuPerfilRoute() {
  const { profile } = useProfile()
  return <MeuPerfilPin profile={profile} />
}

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
            element={
              <RouteErrorBoundary>
                <Index dataVersion={dataVersion} onDataChanged={onDataChanged} />
              </RouteErrorBoundary>
            }
          />
          {/* "Minhas OS de hoje": início de Técnico e Parceiro no celular. */}
          <Route
            path="/minhas-os-hoje"
            element={
              <RouteErrorBoundary>
                <RequireProfile allowed={['tecnico', 'parceiro']}>
                  <MyTodayOrders />
                </RequireProfile>
              </RouteErrorBoundary>
            }
          />
          <Route
            path="/ordens"
            element={
              <RouteErrorBoundary>
                <OrdersPage />
              </RouteErrorBoundary>
            }
          />
          <Route
            path="/ordens/nova"
            element={
              <RouteErrorBoundary>
                <NewOrder />
              </RouteErrorBoundary>
            }
          />
          <Route
            path="/clientes"
            element={
              <RouteErrorBoundary>
                <ClientsPage />
              </RouteErrorBoundary>
            }
          />
          <Route
            path="/clientes/novo"
            element={
              <RouteErrorBoundary>
                <ClientsPage />
              </RouteErrorBoundary>
            }
          />
          <Route
            path="/contratos"
            element={
              <RouteErrorBoundary>
                <ContractsPage dataVersion={dataVersion} />
              </RouteErrorBoundary>
            }
          />
          <Route
            path="/ativos"
            element={
              <RouteErrorBoundary>
                <AssetsPage />
              </RouteErrorBoundary>
            }
          />
          <Route
            path="/ativos/:id"
            element={
              <RouteErrorBoundary>
                <AssetDetailPage />
              </RouteErrorBoundary>
            }
          />
          <Route
            path="/estoque"
            element={
              <RouteErrorBoundary>
                <InventoryPage />
              </RouteErrorBoundary>
            }
          />
          <Route
            path="/agenda"
            element={
              <RouteErrorBoundary>
                <AgendaPage />
              </RouteErrorBoundary>
            }
          />
          <Route
            path="/catalogo-servicos"
            element={
              <RouteErrorBoundary>
                <ServiceCatalogPage />
              </RouteErrorBoundary>
            }
          />
          <Route
            path="/rede-parceiros"
            element={
              <RouteErrorBoundary>
                <PartnerNetworkPage />
              </RouteErrorBoundary>
            }
          />
          {/* "Meu perfil": criar/trocar o PIN de acesso offline — só Técnico e Parceiro. */}
          <Route
            path="/meu-perfil"
            element={
              <RouteErrorBoundary>
                <RequireProfile allowed={['tecnico', 'parceiro']}>
                  <MeuPerfilRoute />
                </RequireProfile>
              </RouteErrorBoundary>
            }
          />
          {/* Relatórios: Gestor, Líder e Comercial; Técnico/Parceiro não veem. */}
          <Route
            path="/relatorios"
            element={
              <RouteErrorBoundary>
                <RequireProfile allowed={['gestor', 'lider', 'comercial']}>
                  <ReportsPage />
                </RequireProfile>
              </RouteErrorBoundary>
            }
          />
          {/* Configurações: só o Gestor vê o item e a rota. */}
          <Route
            path="/configuracoes"
            element={
              <RouteErrorBoundary>
                <RequireProfile allowed={['gestor']}>
                  <ConfiguracoesPage />
                </RequireProfile>
              </RouteErrorBoundary>
            }
          />
          {/* Ajuda: guia rápido por perfil, para todos os perfis. */}
          <Route
            path="/ajuda"
            element={
              <RouteErrorBoundary>
                <AjudaPage />
              </RouteErrorBoundary>
            }
          />
          {/* Usuários: cadastro e gestão de acessos direto na tela, sem e-mail —
              só o Gestor vê o item e a rota. Links antigos de /equipe-acessos
              caem aqui. */}
          <Route path="/equipe-acessos" element={<Navigate to="/usuarios" replace />} />
          <Route
            path="/usuarios"
            element={
              <RouteErrorBoundary>
                <RequireProfile allowed={['gestor']}>
                  <UsuariosPage onDataChanged={onDataChanged} />
                </RequireProfile>
              </RouteErrorBoundary>
            }
          />
          {/* Dentro do app autenticado não existe tela de login: depois de criar
              o PIN (ou abrir em /login já logado), /login volta ao Painel —
              antes caía na página 404. */}
          <Route path="/login" element={<Navigate to="/" replace />} />
          <Route
            path="*"
            element={
              <RouteErrorBoundary>
                <NotFound />
              </RouteErrorBoundary>
            }
          />
        </Routes>
      </Layout>
    </BrowserRouter>
  )
}

function AppRoutes() {
  const {
    authenticated,
    loading,
    pinGate,
    offlineWithoutPin,
    offlinePinBlockReason,
    sessionExpired,
  } = useProfile()

  if (loading) {
    return (
      <div className="flex min-h-dvh items-center justify-center bg-[#F5F7EF]" role="status">
        <span className="sr-only">Carregando sua sessão…</span>
        <div className="size-8 animate-spin rounded-full border-2 border-[#B9D232] border-t-transparent" />
      </div>
    )
  }

  // Link do e-mail de redefinição de senha: tela independente, antes do PIN e do login.
  if (window.location.pathname === '/redefinir-senha') {
    return (
      <BrowserRouter>
        <ResetPassword />
      </BrowserRouter>
    )
  }

  if (!authenticated) {
    if (pinGate) {
      // Portão de PIN: só existe SEM internet, com sessão guardada válida e PIN
      // criado — tela "Destravar com PIN", nunca o e-mail/senha, que não
      // funciona offline. Com internet NUNCA há portão de PIN.
      return (
        <BrowserRouter>
          <UnlockScreen />
        </BrowserRouter>
      )
    }
    if (offlineWithoutPin) {
      // Sem internet, com sessão guardada, mas sem PIN criado: o login não
      // funcionaria offline — mensagem única, sem formulário.
      return (
        <div
          className="flex min-h-dvh flex-col items-center justify-center gap-3 bg-[#F5F7EF] px-4 text-center"
          role="alert"
        >
          <p className="text-lg font-semibold text-[#111311]">Conecte-se à internet para entrar</p>
          <p className="max-w-sm text-sm text-[#6B6B6B]">
            {offlinePinBlockReason === 'expirado'
              ? 'O PIN deste aparelho expirou (mais de 7 dias sem internet). Entre com e-mail e senha para renovar a validade do PIN.'
              : offlinePinBlockReason === 'bloqueado'
                ? 'O PIN deste aparelho foi bloqueado após 5 tentativas erradas. Entre com e-mail e senha para desbloquear.'
                : 'Este aparelho ainda não tem um PIN de acesso. Com sinal, entre normalmente com e-mail e senha e crie o PIN para usar offline.'}
          </p>
        </div>
      )
    }
    return (
      <BrowserRouter>
        <Routes>
          <Route path="/login" element={<Login sessionExpired={sessionExpired} />} />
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
    </ProfileProvider>
  )
}
