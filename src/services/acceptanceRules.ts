/**
 * Regras puras do aceite incontestável do cliente (sem acesso a dados):
 * validação de cada opção, hash de versão dos documentos e estado efetivo
 * do aceite da OS. A camada de serviços (orderAcceptanceService) aplica
 * estas regras; a interface só as exibe.
 */
import type {
  AcceptanceEmailApproval,
  AcceptanceMethod,
  AcceptanceRecord,
  OrderPendency,
  ServiceOrder,
} from '@/data/exampleData'

/** Motivo do aceite por e-mail é obrigatório (texto com pelo menos 10 caracteres). */
export function validateEmailReason(reason: string): string | null {
  if (!reason.trim()) return 'Informe o motivo de não ter colhido a assinatura.'
  if (reason.trim().length < 10) return 'Descreva o motivo com pelo menos 10 caracteres.'
  return null
}

/** E-mail simples (destinatário do aceite por e-mail). */
export function validateRecipientEmail(email: string): string | null {
  if (!email.trim()) return 'Informe o e-mail do responsável pela planta.'
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim()))
    return 'Informe um e-mail válido (ex.: responsavel@empresa.com.br).'
  return null
}

/** Assinatura desenhada é obrigatória na primeira opção. */
export function validateSignature(dataUrl: string): string | null {
  if (!dataUrl || dataUrl.length < 64) return 'A assinatura desenhada é obrigatória.'
  return null
}

/** Nome de quem assina (aceite direto). */
export function validateSignerName(name: string): string | null {
  if (!name.trim()) return 'Informe o nome de quem está assinando.'
  return null
}

/** Cargo/Função de quem assina (aceite direto). */
export function validateSignerRole(role: string): string | null {
  if (!role.trim()) return 'Informe o cargo/função de quem está assinando.'
  return null
}

/**
 * Hash simples e determinístico do conteúdo aceito (relatório + laudos):
 * versão dos documentos registrada no aceite. Não é criptográfico — é
 * rastreabilidade (o mesmo conteúdo gera a mesma versão).
 */
export function documentsVersion(documents: string[]): string {
  const content = documents.join('\n').toLowerCase().trim()
  let h1 = 0x811c9dc5
  let h2 = 0x1000193
  for (let i = 0; i < content.length; i += 1) {
    const code = content.charCodeAt(i)
    h1 = (h1 ^ code) * 0x01000193
    h1 >>>= 0
    h2 = (h2 + code * (i + 7)) >>> 0
  }
  return `v${(h1 >>> 0).toString(16).padStart(8, '0')}-${h2.toString(16).padStart(8, '0')}`
}

/** O aceite por e-mail do registro está aguardando aprovação do Líder? */
export function needsLeaderApproval(record: AcceptanceRecord): boolean {
  return record.method === 'email' && record.emailApproval === 'pendente'
}

/**
 * Estado efetivo do aceite da OS: o último registro que vale como aceite.
 * Assinatura direta vale imediatamente; e-mail só vale com aprovação do
 * Líder Técnico (aprovado). Reprovado não vale e não trava como pendência
 * de aceite (fica no histórico como risco registrado).
 */
export function effectiveAcceptance(
  history: AcceptanceRecord[] | undefined,
): { record: AcceptanceRecord; pendingApproval: boolean } | null {
  const records = history ?? []
  for (let i = records.length - 1; i >= 0; i -= 1) {
    const record = records[i]
    if (record.method === 'assinatura') return { record, pendingApproval: false }
    if (record.emailApproval === 'aprovado') return { record, pendingApproval: false }
    if (record.emailApproval === 'reprovado') continue
    // e-mail pendente de aprovação: é o estado atual (não conta como aceite)
    return { record, pendingApproval: true }
  }
  return null
}

/** Há aceite por e-mail aguardando aprovação do Líder Técnico? */
export function hasPendingEmailAcceptance(order: ServiceOrder): boolean {
  return effectiveAcceptance(order.acceptanceHistory)?.pendingApproval === true
}

/** Há pendência de aceite sem tratativa (impede concluir a OS)? */
export function hasOpenAcceptancePendency(
  pendencies: OrderPendency[] | undefined,
): OrderPendency | null {
  return (pendencies ?? []).find((p) => p.source === 'aceite' && !p.resolved) ?? null
}

/**
 * Motivos que impedem a conclusão (ou o faturamento) da OS por causa do
 * aceite: pendência de aceite sem tratativa ou aceite por e-mail aguardando
 * a aprovação do Líder Técnico. Lista vazia = nada bloqueia o fechamento.
 * Usada por orderService.updateStatus antes de permitir "Concluída"/"Faturada".
 */
export function openAcceptanceBlocks(order: {
  acceptanceHistory?: AcceptanceRecord[]
  pendencies?: OrderPendency[]
}): string[] {
  const blocks: string[] = []
  if (effectiveAcceptance(order.acceptanceHistory)?.pendingApproval) {
    blocks.push('há aceite por e-mail aguardando aprovação do Líder Técnico')
  }
  const pendency = hasOpenAcceptancePendency(order.pendencies)
  if (pendency) {
    blocks.push(`há pendência de aceite sem tratativa ("${pendency.description}")`)
  }
  return blocks
}

/**
 * Captura a localização (GPS) do aparelho no momento do aceite, SEM bloquear
 * o fluxo: resolve { available: false } quando o navegador nega a permissão,
 * o GPS está indisponível ou há timeout — o aceite é então gravado como
 * "Localização não disponível" em vez de quebrar a assinatura.
 */
export async function captureLocation(): Promise<{
  available: boolean
  latitude?: number
  longitude?: number
}> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({ available: false })
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          available: true,
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
        }),
      () => resolve({ available: false }),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    )
  })
}

/** Estado agregado do aceite para interface e travas. */
export function acceptanceStateFor(order: {
  acceptanceHistory?: AcceptanceRecord[]
  pendencies?: OrderPendency[]
}): {
  method: AcceptanceMethod | null
  pendingApproval: boolean
  openPendency: OrderPendency | null
  record: AcceptanceRecord | null
} {
  const effective = effectiveAcceptance(order.acceptanceHistory)
  return {
    method: effective?.record.method ?? null,
    pendingApproval: effective?.pendingApproval ?? false,
    openPendency: hasOpenAcceptancePendency(order.pendencies),
    record: effective?.record ?? null,
  }
}
