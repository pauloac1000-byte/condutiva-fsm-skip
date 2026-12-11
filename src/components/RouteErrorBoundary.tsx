import { Component, type ErrorInfo, type ReactNode } from 'react'
import { useLocation } from 'react-router-dom'

import { Button } from '@/components/ui/button'

interface ErrorBoundaryProps {
  children: ReactNode
}

interface ErrorBoundaryState {
  hasError: boolean
}

class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { hasError: false }

  static getDerivedStateFromError(): ErrorBoundaryState {
    return { hasError: true }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Motivo exato no console: mensagem original + stack do React, para
    // reproduzir crashes como o da rota "/" sem ver o erro em tela.
    console.error(
      `[boundary] Crash na rota "${window.location.pathname}" — ${error.name}: ${error.message}`,
      error,
      info.componentStack,
    )
  }

  private handleReload = () => {
    this.setState({ hasError: false })
  }

  render() {
    if (this.state.hasError) {
      return (
        <div
          role="alert"
          className="flex min-h-[50vh] flex-col items-center justify-center gap-4 py-12 text-center"
        >
          <h1 className="text-xl font-semibold">Esta tela teve um problema</h1>
          <p className="text-sm text-muted-foreground">
            Tente recarregar a tela. O restante do aplicativo continua disponível.
          </p>
          <Button type="button" onClick={this.handleReload}>
            Recarregar
          </Button>
        </div>
      )
    }
    return this.props.children
  }
}

/**
 * Contém um erro de JavaScript dentro da tela (rota) que falhou.
 * Fica DENTRO do Layout: menu lateral e cabeçalho continuam funcionando.
 * "Recarregar" remonta a tela sem recarregar a página. Ao trocar de rota,
 * o estado de erro é descartado (key = caminho).
 */
export function RouteErrorBoundary({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()
  return <ErrorBoundary key={pathname}>{children}</ErrorBoundary>
}
