/**
 * Bloco "Aceite do cliente" do diálogo de Detalhes da OS: aceite incontestável
 * com duas opções (assinatura direta no aparelho — primeira opção; e-mail —
 * segunda, risco maior com aprovação do Líder Técnico), pendências de
 * ressalva com tratativa e histórico completo de aceite.
 * Toda a regra vive em orderAcceptanceService / acceptanceRules — aqui é só
 * interface. NUNCA há caminho para WhatsApp/print/foto como evidência.
 */
import { useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Loader2,
  Mail,
  MapPin,
  PenLine,
  ShieldAlert,
  Wrench,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { SignaturePad } from '@/components/SignaturePad'
import { formatDateTime } from '@/components/dashboard/DashboardPrimitives'
import type { AcceptanceRecord, AcceptanceEmailApproval, OrderPendency } from '@/data/exampleData'
import { useProfile } from '@/contexts/ProfileContext'
import { useToast } from '@/hooks/use-toast'

type AcceptanceMode = 'assinatura' | 'email'

interface OrderLike {
  id: string
  plantId?: string
  plantName?: string
  acceptanceHistory?: AcceptanceRecord[]
  pendencies?: OrderPendency[]
}

const APPROVAL_BADGE: Record<AcceptanceEmailApproval, string> = {
  pendente: 'border-[#E0A100]/35 bg-[#E0A100]/[0.14] text-[#7A5800]',
  aprovado: 'border-[#2E7D32]/25 bg-[#2E7D32]/[0.10] text-[#2E7D32]',
  reprovado: 'border-[#C62828]/30 bg-[#C62828]/[0.10] text-[#B32222]',
}

/** Pede a localização (GPS) sem bloquear: resolve com null quando negada. */
function requestLocation(): Promise<{ lat: number | null; lng: number | null }> {
  return new Promise((resolve) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      resolve({ lat: null, lng: null })
      return
    }
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
      () => resolve({ lat: null, lng: null }),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    )
  })
}

function RecordCard({ record }: { record: AcceptanceRecord }) {
  const isEmail = record.method === 'email'
  return (
    <li className="rounded-xl border border-border bg-muted/25 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <p className="flex items-center gap-1.5 text-sm font-medium text-foreground">
          {isEmail ? (
            <Mail className="size-4 text-[#7A5800]" aria-hidden="true" />
          ) : (
            <PenLine className="size-4 text-[#2E7D32]" aria-hidden="true" />
          )}
          {isEmail ? 'Aceite por e-mail' : 'Assinatura direta'}
        </p>
        {isEmail && record.emailApproval && (
          <Badge variant="outline" className={APPROVAL_BADGE[record.emailApproval]}>
            {record.emailApproval === 'pendente'
              ? 'Risco maior — aguarda Líder'
              : record.emailApproval === 'aprovado'
                ? 'Aprovado pelo Líder'
                : 'Reprovado pelo Líder'}
          </Badge>
        )}
      </div>
      <p className="mt-1 text-xs text-muted-foreground">
        {record.collectedBy} · {formatDateTime(record.timestamp)}
      </p>
      {record.clientConsiderations && (
        <p className="mt-2 text-sm text-foreground">
          <span className="font-medium">Considerações:</span> {record.clientConsiderations}
        </p>
      )}
      {record.signerName && (
        <p className="text-sm text-foreground">
          <span className="font-medium">Assinado por:</span> {record.signerName} ·{' '}
          {record.signerRole}
        </p>
      )}
      {isEmail && (
        <>
          {record.emailReason && (
            <p className="mt-2 text-sm text-foreground">
              <span className="font-medium">Motivo (sem assinatura):</span> {record.emailReason}
            </p>
          )}
          {record.recipientEmail && (
            <p className="text-sm text-foreground">
              <span className="font-medium">Destinatário:</span> {record.recipientEmail}
            </p>
          )}
          {record.emailToken && (
            <p className="font-mono text-xs text-muted-foreground">
              Link único: {record.emailToken}
            </p>
          )}
        </>
      )}
      {record.reservations && (
        <p className="mt-2 rounded-lg bg-[#E0A100]/[0.12] px-3 py-2 text-xs font-medium text-[#7A5800]">
          <AlertTriangle className="mr-1 inline size-3.5 align-[-2px]" aria-hidden="true" />
          Ressalva: {record.reservations}
        </p>
      )}
      <p className="mt-2 flex items-center gap-1 text-xs text-muted-foreground">
        <MapPin className="size-3.5" aria-hidden="true" />
        {record.locationText}
      </p>
      {record.documentsHash && (
        <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
          <Clock className="size-3.5" aria-hidden="true" />
          Versão dos documentos: {record.documentsHash}
          {record.documents && ` · ${record.documents.join(', ')}`}
        </p>
      )}
      {record.signatureDataUrl && (
        <img
          src={record.signatureDataUrl}
          alt={`Assinatura de ${record.signerName ?? 'cliente'}`}
          width={260}
          height={90}
          className="mt-2 h-[90px] w-[260px] rounded-lg border border-border bg-white object-contain"
        />
      )}
    </li>
  )
}

export function AcceptanceSection({
  order,
  canCollect,
  canReview,
  busy,
  onAcceptanceSaved,
  onReviewEmail,
  onResolvePendency,
}: {
  order: OrderLike
  /** Técnico/parceiro/gestor/líder coletam o aceite em campo. */
  canCollect: boolean
  /** Só o Líder Técnico (e o Gestor) aprova o aceite por e-mail. */
  canReview: boolean
  busy: boolean
  onAcceptanceSaved: () => void
  onReviewEmail: (recordId: string, decision: 'aprovado' | 'reprovado') => void
  onResolvePendency: (pendencyId: string, resolution: string) => void
}) {
  const { toast } = useToast()
  const history = order.acceptanceHistory ?? []
  const pendencies = (order.pendencies ?? []).filter((p) => p.source === 'aceite')
  const openPendencies = pendencies.filter((p) => !p.resolved)
  const [mode, setMode] = useState<AcceptanceMode | null>(null)
  const [considerations, setConsiderations] = useState('')
  const [signerName, setSignerName] = useState('')
  const [signerRole, setSignerRole] = useState('')
  const [signature, setSignature] = useState<string | null>(null)
  const [emailReason, setEmailReason] = useState('')
  const [recipientEmail, setRecipientEmail] = useState('')
  const [reservations, setReservations] = useState('')
  const [saving, setSaving] = useState(false)
  const [resolving, setResolving] = useState<string | null>(null)
  const [resolution, setResolution] = useState('')

  async function saveAcceptance() {
    setSaving(true)
    try {
      if (mode === 'assinatura') {
        const location = await requestLocation()
        const { orderAcceptanceService } = await import('@/services/orderAcceptance')
        await orderAcceptanceService.saveSignatureAcceptance(order.id, {
          clientConsiderations: considerations,
          signerName,
          signerRole,
          signatureDataUrl: signature ?? '',
          reservations: reservations.trim() || undefined,
          location,
        })
      } else {
        const { orderAcceptanceService } = await import('@/services/orderAcceptance')
        await orderAcceptanceService.saveEmailAcceptance(order.id, {
          emailReason,
          recipientEmail: recipientEmail.trim() || undefined,
          reservations: reservations.trim() || undefined,
        })
      }
      toast({
        title:
          mode === 'assinatura'
            ? 'Aceite registrado com assinatura'
            : 'Aceite por e-mail registrado (risco maior)',
        description:
          mode === 'assinatura'
            ? 'Data, hora, localização e versão dos documentos gravados na OS.'
            : 'Aguarda aprovação do Líder Técnico para valer como aceite.',
      })
      setMode(null)
      setConsiderations('')
      setSignerName('')
      setSignerRole('')
      setSignature(null)
      setEmailReason('')
      setRecipientEmail('')
      setReservations('')
      onAcceptanceSaved()
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Não foi possível registrar o aceite',
        description: error instanceof Error ? error.message : 'Erro inesperado.',
      })
    } finally {
      setSaving(false)
    }
  }

  const canSaveSignature =
    mode === 'assinatura' && Boolean(signature?.length) && signerName.trim() && signerRole.trim()
  const canSaveEmail = mode === 'email' && emailReason.trim().length >= 10

  return (
    <div className="space-y-4">
      {/* Pendências de aceite (ressalvas) — bloqueiam a conclusão da OS. */}
      {pendencies.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-foreground">Pendências de aceite</p>
          <ul className="space-y-2" role="list">
            {pendencies.map((pendency) => (
              <li
                key={pendency.id}
                className={`rounded-xl border p-3 ${
                  pendency.resolved
                    ? 'border-border bg-muted/25'
                    : 'border-[#C62828]/30 bg-[#C62828]/[0.06]'
                }`}
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="text-sm text-foreground">
                    <ShieldAlert
                      className={`mr-1 inline size-4 align-[-2px] ${
                        pendency.resolved ? 'text-[#2E7D32]' : 'text-[#B32222]'
                      }`}
                      aria-hidden="true"
                    />
                    {pendency.description}
                  </p>
                  {pendency.resolved ? (
                    <Badge
                      variant="outline"
                      className="border-[#2E7D32]/25 bg-[#2E7D32]/[0.10] text-[#2E7D32]"
                    >
                      Resolvida
                    </Badge>
                  ) : (
                    <Badge
                      variant="outline"
                      className="border-[#C62828]/30 bg-[#C62828]/[0.10] text-[#B32222]"
                    >
                      Impede a conclusão
                    </Badge>
                  )}
                </div>
                <p className="mt-1 text-xs text-muted-foreground">
                  Aberta por {pendency.openedBy}, {formatDateTime(pendency.openedAt)}
                </p>
                {pendency.resolved ? (
                  <p className="mt-2 rounded-lg bg-[#2E7D32]/[0.08] px-3 py-2 text-xs text-[#2E7D32]">
                    <Wrench className="mr-1 inline size-3.5 align-[-2px]" aria-hidden="true" />
                    Tratativa de {pendency.resolvedBy}
                    {pendency.resolvedAt ? `, ${formatDateTime(pendency.resolvedAt)}` : ''}:{' '}
                    {pendency.resolution}
                  </p>
                ) : (
                  canCollect && (
                    <div className="mt-2 space-y-2">
                      {resolving === pendency.id ? (
                        <div className="space-y-2">
                          <Label htmlFor={`pendency-resolution-${pendency.id}`}>
                            Tratativa da pendência
                          </Label>
                          <Textarea
                            id={`pendency-resolution-${pendency.id}`}
                            value={resolution}
                            onChange={(event) => setResolution(event.target.value)}
                            placeholder="Ex.: peça substituída e cliente ciente; nova visita agendada…"
                            rows={2}
                            autoComplete="off"
                          />
                          <div className="flex gap-2">
                            <Button
                              type="button"
                              size="sm"
                              disabled={busy || !resolution.trim()}
                              onClick={() => {
                                onResolvePendency(pendency.id, resolution.trim())
                                setResolution('')
                                setResolving(null)
                              }}
                            >
                              {busy && (
                                <Loader2 className="mr-1 size-4 animate-spin" aria-hidden="true" />
                              )}
                              Registrar tratativa
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              disabled={busy}
                              onClick={() => {
                                setResolving(null)
                                setResolution('')
                              }}
                            >
                              Cancelar
                            </Button>
                          </div>
                        </div>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={busy}
                          onClick={() => setResolving(pendency.id)}
                        >
                          <Wrench className="mr-1.5 size-4" aria-hidden="true" />
                          Adicionar tratativa
                        </Button>
                      )}
                    </div>
                  )
                )}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Histórico de aceite (quem, quando, opção, motivo, ressalvas, versão). */}
      {history.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-medium text-foreground">Histórico de aceite</p>
          <ul className="space-y-2" role="list">
            {history.map((record) => (
              <RecordCard key={record.id} record={record} />
            ))}
          </ul>
          {history.some((r) => r.method === 'email' && r.emailApproval === 'pendente') &&
            canReview && (
              <div className="space-y-2 rounded-xl border border-[#E0A100]/40 bg-[#E0A100]/[0.08] p-3">
                <p className="text-sm font-medium text-[#7A5800]">
                  <AlertTriangle className="mr-1 inline size-4 align-[-2px]" aria-hidden="true" />
                  Aceite por e-mail aguardando sua aprovação (risco maior)
                </p>
                {history
                  .filter((r) => r.method === 'email' && r.emailApproval === 'pendente')
                  .map((record) => (
                    <div key={record.id} className="flex flex-wrap gap-2">
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => onReviewEmail(record.id, 'aprovado')}
                      >
                        <CheckCircle2 className="mr-1.5 size-4" aria-hidden="true" />
                        Aprovar aceite por e-mail
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        disabled={busy}
                        onClick={() => onReviewEmail(record.id, 'reprovado')}
                      >
                        Reprovar
                      </Button>
                    </div>
                  ))}
              </div>
            )}
        </div>
      )}

      {/* Coleta do aceite: técnico/parceiro (e gestor/líder). */}
      {canCollect && (
        <div className="space-y-3 rounded-xl border border-border p-3">
          {!mode && (
            <div className="space-y-2">
              <p className="text-sm font-medium text-foreground">Coletar aceite do cliente</p>
              <p className="text-xs text-muted-foreground">
                Primeira opção: assinatura direta no aparelho (funciona sem internet). Sem
                assinatura, o aceite por e-mail é registrado como risco maior e exige aprovação do
                Líder Técnico.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="sm" onClick={() => setMode('assinatura')}>
                  <PenLine className="mr-1.5 size-4" aria-hidden="true" />
                  Assinatura no aparelho
                </Button>
                <Button type="button" size="sm" variant="outline" onClick={() => setMode('email')}>
                  <Mail className="mr-1.5 size-4" aria-hidden="true" />
                  Aceite por e-mail
                </Button>
              </div>
            </div>
          )}

          {mode && (
            <div className="space-y-3">
              <p className="text-sm font-medium text-foreground">
                {mode === 'assinatura'
                  ? 'Assinatura direta no aparelho'
                  : 'Aceite por e-mail (sem assinatura)'}
              </p>
              {mode === 'assinatura' && (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="acceptance-considerations">Considerações do cliente</Label>
                    <Textarea
                      id="acceptance-considerations"
                      value={considerations}
                      onChange={(event) => setConsiderations(event.target.value)}
                      placeholder="Observações do cliente sobre o serviço executado…"
                      rows={2}
                      autoComplete="off"
                    />
                  </div>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <div className="space-y-1.5">
                      <Label htmlFor="acceptance-signer-name">Nome</Label>
                      <Input
                        id="acceptance-signer-name"
                        value={signerName}
                        onChange={(event) => setSignerName(event.target.value)}
                        placeholder="Quem assina"
                        autoComplete="off"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="acceptance-signer-role">Cargo/Função</Label>
                      <Input
                        id="acceptance-signer-role"
                        value={signerRole}
                        onChange={(event) => setSignerRole(event.target.value)}
                        placeholder="Ex.: Supervisor de produção"
                        autoComplete="off"
                      />
                    </div>
                  </div>
                  <div className="space-y-1.5">
                    <Label>Assinatura</Label>
                    <SignaturePad onChange={setSignature} disabled={saving} />
                  </div>
                </>
              )}
              {mode === 'email' && (
                <>
                  <div className="space-y-1.5">
                    <Label htmlFor="acceptance-email-reason">
                      Motivo de não ter colhido a assinatura
                    </Label>
                    <Textarea
                      id="acceptance-email-reason"
                      value={emailReason}
                      onChange={(event) => setEmailReason(event.target.value)}
                      placeholder="Ex.: responsável pela planta não estava presente na visita…"
                      rows={2}
                      autoComplete="off"
                    />
                    {emailReason.trim().length > 0 && emailReason.trim().length < 10 && (
                      <p className="text-xs text-[#B32222]">
                        Descreva o motivo com pelo menos 10 caracteres.
                      </p>
                    )}
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="acceptance-recipient-email">
                      E-mail do responsável pela planta
                    </Label>
                    <Input
                      id="acceptance-recipient-email"
                      type="email"
                      value={recipientEmail}
                      onChange={(event) => setRecipientEmail(event.target.value)}
                      placeholder="Preenchido com o contato da planta quando houver"
                      autoComplete="email"
                    />
                    <p className="text-xs text-muted-foreground">
                      Deixe vazio para usar o e-mail cadastrado da planta; sem cadastro, informe o
                      destinatário. O envio é registrado na OS (sem e-mail real).
                    </p>
                  </div>
                </>
              )}
              {/* Ressalva opcional, nas duas opções — vira pendência na OS. */}
              <div className="space-y-1.5">
                <Label htmlFor="acceptance-reservations">Ressalvas (opcional)</Label>
                <Textarea
                  id="acceptance-reservations"
                  value={reservations}
                  onChange={(event) => setReservations(event.target.value)}
                  placeholder="Ex.: aceito mediante reposição do sensor X até 15/06…"
                  rows={2}
                  autoComplete="off"
                />
                <p className="text-xs text-muted-foreground">
                  Preenchida, a ressalva vira pendência na OS e impede a conclusão até a tratativa.
                </p>
              </div>
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    busy || saving || (mode === 'assinatura' ? !canSaveSignature : !canSaveEmail)
                  }
                  onClick={saveAcceptance}
                >
                  {saving && <Loader2 className="mr-1 size-4 animate-spin" aria-hidden="true" />}
                  Salvar aceite
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy || saving}
                  onClick={() => {
                    setMode(null)
                    setSignature(null)
                    setEmailReason('')
                    setRecipientEmail('')
                    setReservations('')
                  }}
                >
                  Cancelar
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
