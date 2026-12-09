/**
 * Store em memória dos alertas operacionais que não vivem no banco:
 * base derivada de dados reais (certificações, rede de parceiros, estoque) e
 * alertas gerados em runtime (proposta aceita, laudo, conflito de sync).
 * Substitui o array exampleData.alerts — mantido em memória porque o alerta é
 * efêmero de sessão; o estado de leitura de certificações é guardado aqui.
 */
export interface OperationalAlertBase {
  id: string
  /** 'SLA' | 'Estoque' | 'Equipe' | 'Proposta' | 'Laudo' | 'Conflito' | 'Sync' */
  type: string
  severity: 'info' | 'warning' | 'danger'
  title: string
  description: string
  date: string
  read: boolean
  /** Login do perfil de equipe citado no alerta (filtro por perfil). */
  teamProfile?: string
  /** Nº da OS citada no alerta (filtro por perfil técnico/parceiro). */
  orderId?: string
}

const derivedAlerts: OperationalAlertBase[] = []

/** Registra/atualiza um alerta derivado por id estável (não duplica). */
export function registerDerivedAlert(alert: OperationalAlertBase): void {
  const existing = derivedAlerts.findIndex((item) => item.id === alert.id)
  const next: OperationalAlertBase = { ...alert, date: new Date().toISOString() }
  if (existing >= 0) derivedAlerts[existing] = next
  else derivedAlerts.unshift(next)
}

/** Remove um alerta derivado por id (ex.: voltou a ter saldo). */
export function removeDerivedAlert(alertId: string): void {
  const index = derivedAlerts.findIndex((item) => item.id === alertId)
  if (index >= 0) derivedAlerts.splice(index, 1)
}

/** Alertas derivados atuais (base para o alertService montar a lista). */
export function derivedAlertsSnapshot(): OperationalAlertBase[] {
  return [...derivedAlerts]
}

/** Estado de leitura dos alertas derivados (não persiste — efêmero). */
export const derivedReadAlertIds = new Set<string>()
