import { Navigate } from 'react-router-dom'

import { useProfile } from '@/contexts/ProfileContext'
import type { ProfileRole } from '@/services/sessionService'

interface RequireProfileProps {
  allowed: ProfileRole[]
  children: React.ReactNode
}

/** Guarda de rota por perfil: quem não está na lista é mandado para o Painel —
 * a tela não renderiza nada para eles (o servidor também recusa as operações). */
export function RequireProfile({ allowed, children }: RequireProfileProps) {
  const { profile } = useProfile()
  if (!profile || !allowed.includes(profile)) {
    return <Navigate to="/" replace />
  }
  return <>{children}</>
}
