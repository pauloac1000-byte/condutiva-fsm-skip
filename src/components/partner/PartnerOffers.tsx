import { useCallback, useEffect, useMemo, useState } from 'react'
import { AlertTriangle, Check, Clock, HandCoins, Loader2, UserRound, X } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import { exampleData } from '@/data/exampleData'
import { currentAccessContext } from '@/services/accessControl'
import { partnerOfferService } from '@/services/partnerOfferService'
import type { PartnerOffer } from '@/services/partnerOfferService'
import { partnerNetworkService } from '@/services/partnerNetworkService'

const FORMAT_BRL = new Intl.NumberFormat('pt-BR', {
  style: 'currency',
  currency: 'BRL',
})

function formatBRL(value?: number): string {
  if (value === undefined || !Number.isFinite(value)) return '—'
  return FORMAT_BRL.format(value)
}

function parseBRLInput(raw: string): number | null {
  const normalized = raw
    .trim()
    .replace(/\s/g, '')
    .replace(/R\$/i, '')
    .replace(/\./g, '')
    .replace(',', '.')
  if (!normalized) return null
  const value = Number(normalized)
  return Number.isFinite(value) && value > 0 ? value : null
}

function minutesLeft(expiresAt: string): number {
  return Math.max(0, Math.floor((new Date(expiresAt).getTime() - Date.now()) / 60_000))
}

function countdownLabel(expiresAt: string): string {
  const total = minutesLeft(expiresAt)
  const h = Math.floor(total / 60)
  const m = total % 60
  return h > 0 ? `${h}h ${String(m).padStart(2, '0')}min` : `${m}min`
}

function useNowTick(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    const timer = window.setInterval(() => setNow(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [active])
  return now
}

/** Diálogo do Líder Técnico/Gestor: escolher o parceiro e o valor acordado. */
export function OfferPartnerDialog({
  order,
  open,
  onOpenChange,
  onOffered,
}: {
  order: { id: string; location: string; clientName?: string }
  open: boolean
  onOpenChange: (open: boolean) => void
  onOffered: () => void
}) {
  const { toast } = useToast()
  const [partners, setPartners] = useState<
    { id: string; name: string; baseCity: string; approved: boolean }[]
  >([])
  const [partnerId, setPartnerId] = useState<string>('')
  const [valueText, setValueText] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    // Só parceiros APROVADOS na Rede de Parceiros podem receber a oferta —
    // os demais aparecem desabilitados com o selo "Não aprovado".
    setPartners(
      exampleData.team
        .filter((member) => member.active && member.type === 'Parceiro')
        .map((member) => ({
          id: member.id,
          name: member.name,
          baseCity: member.baseCity,
          approved: partnerNetworkService.isTeamMemberApproved(member),
        })),
    )
    setPartnerId('')
    setValueText('')
  }, [open])

  const parsedValue = parseBRLInput(valueText)
  const canSubmit = partnerId !== '' && parsedValue !== null && !busy

  async function handleSubmit() {
    if (parsedValue === null || !partnerId) return
    setBusy(true)
    try {
      await partnerOfferService.createOffer({
        orderId: order.id,
        partnerId,
        value: parsedValue,
      })
      toast({
        title: 'Oferta enviada ao parceiro',
        description: `${order.id}: resposta esperada em até 2 horas.`,
      })
      onOpenChange(false)
      onOffered()
    } catch (error) {
      toast({
        title: error instanceof Error ? error.message : 'Não foi possível enviar a oferta.',
        variant: 'destructive',
      })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <HandCoins className="size-5 text-primary" aria-hidden="true" />
            Oferecer OS a parceiro
          </DialogTitle>
          <DialogDescription>
            {order.id} — {order.clientName ?? 'Cliente não informado'} · {order.location}. O
            parceiro tem até 2 horas para aceitar ou recusar; sem resposta, a OS volta para a sua
            fila.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="offer-partner">Parceiro externo</Label>
            <Select value={partnerId} onValueChange={setPartnerId}>
              <SelectTrigger id="offer-partner" aria-label="Parceiro externo">
                <SelectValue placeholder="Selecione o parceiro da Equipe" />
              </SelectTrigger>
              <SelectContent>
                {partners.map((partner) => (
                  <SelectItem key={partner.id} value={partner.id} disabled={!partner.approved}>
                    {partner.name} — {partner.baseCity}
                    {!partner.approved && ' (Não aprovado na rede)'}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {partners.length > 0 && partners.every((partner) => !partner.approved) && (
              <p role="alert" className="text-xs font-semibold text-destructive">
                Nenhum parceiro aprovado na Rede de Parceiros — conclua o funil antes de oferecer
                OS.
              </p>
            )}
          </div>
          <div className="space-y-2">
            <Label htmlFor="offer-value">Valor acordado por OS (R$)</Label>
            <Input
              id="offer-value"
              inputMode="decimal"
              placeholder="0,00"
              value={valueText}
              onChange={(event) => setValueText(event.target.value)}
              autoComplete="off"
            />
            {valueText.trim() !== '' && parsedValue === null && (
              <p role="alert" className="text-xs font-semibold text-destructive">
                Informe um valor maior que zero (ex.: 1.250,00).
              </p>
            )}
          </div>
        </div>
        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          <Button type="button" disabled={!canSubmit} onClick={() => void handleSubmit()}>
            {busy ? <Loader2 className="mr-1 size-4 animate-spin" aria-hidden="true" /> : null}
            Confirmar oferta
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Seção "Ofertas recebidas" do Parceiro Externo: ofertas pendentes com
 * contagem regressiva de 2h e botões Aceitar/Recusar (motivo opcional).
 */
export function PartnerOffersSection() {
  const { toast } = useToast()
  const [offers, setOffers] = useState<PartnerOffer[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)
  const [rejecting, setRejecting] = useState<PartnerOffer | null>(null)
  const [rejectReason, setRejectReason] = useState('')

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      setOffers(await partnerOfferService.listForPartner())
    } catch {
      setOffers([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  useNowTick(offers.some((offer) => offer.status === 'Pendente'))

  async function handleAccept(offer: PartnerOffer) {
    setBusyId(offer.id)
    try {
      await partnerOfferService.accept(offer.id)
      toast({
        title: 'Oferta aceita',
        description: `${offer.orderId} ficou designada a você — execute pelo app de campo normalmente.`,
      })
      await reload()
    } catch (error) {
      toast({
        title: error instanceof Error ? error.message : 'Não foi possível aceitar a oferta.',
        variant: 'destructive',
      })
    } finally {
      setBusyId(null)
    }
  }

  async function handleReject() {
    if (!rejecting) return
    setBusyId(rejecting.id)
    try {
      await partnerOfferService.reject(rejecting.id, rejectReason)
      toast({
        title: 'Oferta recusada',
        description: `${rejecting.orderId} voltou ao Líder Técnico.`,
      })
      setRejecting(null)
      setRejectReason('')
      await reload()
    } catch (error) {
      toast({
        title: error instanceof Error ? error.message : 'Não foi possível recusar a oferta.',
        variant: 'destructive',
      })
    } finally {
      setBusyId(null)
    }
  }

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/35 p-4 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        Carregando ofertas recebidas…
      </div>
    )
  }

  return (
    <div className="space-y-3">
      {offers.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-muted/35 p-4 text-center text-sm text-muted-foreground">
          Nenhuma oferta pendente. Você será avisado no sino quando o Líder oferecer uma OS.
        </p>
      ) : (
        offers.map((offer) => {
          const urgent = minutesLeft(offer.expiresAt) <= 30
          return (
            <div
              key={offer.id}
              className={cn(
                'rounded-xl border p-3',
                urgent ? 'border-[#C62828]/30 bg-[#C62828]/[0.06]' : 'border-border bg-card',
              )}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-foreground">{offer.orderId}</span>
                  <Badge variant="outline" className="text-[11px]">
                    Valor acordado {formatBRL(offer.value)}
                  </Badge>
                </div>
                <span
                  className={cn(
                    'flex items-center gap-1 text-xs font-bold tabular-nums',
                    urgent ? 'text-[#B32222]' : 'text-[#7A5800]',
                  )}
                >
                  <Clock className="size-3.5" aria-hidden="true" />
                  Expira em {countdownLabel(offer.expiresAt)}
                </span>
              </div>
              <p className="mt-1 text-xs text-muted-foreground">Oferecida por {offer.offeredBy}.</p>
              <div className="mt-2 flex gap-2">
                <Button
                  size="sm"
                  disabled={busyId !== null}
                  onClick={() => void handleAccept(offer)}
                >
                  {busyId === offer.id ? (
                    <Loader2 className="mr-1 size-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <Check className="mr-1 size-4" aria-hidden="true" />
                  )}
                  Aceitar
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busyId !== null}
                  onClick={() => {
                    setRejecting(offer)
                    setRejectReason('')
                  }}
                >
                  <X className="mr-1 size-4" aria-hidden="true" />
                  Recusar
                </Button>
              </div>
            </div>
          )
        })
      )}

      <Dialog
        open={rejecting !== null}
        onOpenChange={(open) => {
          if (!open) setRejecting(null)
        }}
      >
        <DialogContent className="sm:max-w-sm">
          <DialogHeader>
            <DialogTitle>Recusar oferta</DialogTitle>
            <DialogDescription>
              {rejecting?.orderId} volta para a fila do Líder Técnico e ele é avisado no sino. O
              motivo é opcional.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-2">
            <Label htmlFor="offer-reject-reason">Motivo (opcional)</Label>
            <Input
              id="offer-reject-reason"
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              placeholder="Ex.: sem disponibilidade na data"
            />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => setRejecting(null)}>
              Voltar
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={busyId !== null}
              onClick={() => void handleReject()}
            >
              {busyId === rejecting?.id ? (
                <Loader2 className="mr-1 size-4 animate-spin" aria-hidden="true" />
              ) : null}
              Confirmar recusa
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/**
 * Visão "Meus pagamentos" do Parceiro Externo: OS com TODOS os entregáveis
 * validados somam o valor acordado; as demais aparecem como pendentes.
 */
export function PartnerPaymentsSection() {
  const [rows, setRows] = useState<
    Awaited<ReturnType<typeof partnerOfferService.paymentsForPartner>>
  >([])
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      setRows(await partnerOfferService.paymentsForPartner())
    } catch {
      setRows([])
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const { validated, pending } = useMemo(
    () => ({
      validated: rows.filter((row) => row.validated && row.value !== undefined),
      pending: rows.filter((row) => !(row.validated && row.value !== undefined)),
    }),
    [rows],
  )
  const total = validated.reduce((sum, row) => sum + (row.value ?? 0), 0)

  if (loading) {
    return (
      <div className="flex items-center gap-2 rounded-xl border border-border bg-muted/35 p-4 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        Calculando pagamentos…
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#B9D232]/40 bg-[#B9D232]/10 p-3">
        <p className="text-sm font-semibold text-foreground">Total a receber (validado)</p>
        <p className="text-lg font-bold tabular-nums text-foreground">{formatBRL(total)}</p>
      </div>

      <div>
        <h4 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
          Validado — entra no relatório de pagamento
        </h4>
        {validated.length === 0 ? (
          <p className="mt-2 rounded-xl border border-dashed border-border bg-muted/35 p-4 text-center text-sm text-muted-foreground">
            Nenhuma OS com todos os entregáveis validados ainda.
          </p>
        ) : (
          <ul className="mt-2 space-y-2" role="list">
            {validated.map((row) => (
              <li
                key={row.orderId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card p-3"
              >
                <div className="flex items-center gap-2">
                  <Check className="size-4 text-[#2E7D32]" aria-hidden="true" />
                  <span className="text-sm font-semibold text-foreground">{row.orderId}</span>
                  <span className="text-xs text-muted-foreground">
                    {row.clientName ?? 'Cliente não informado'} · {row.location}
                  </span>
                </div>
                <span className="text-sm font-bold tabular-nums">{formatBRL(row.value)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>

      {pending.length > 0 && (
        <div>
          <h4 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
            Em execução / aguardando validação — não soma
          </h4>
          <ul className="mt-2 space-y-2" role="list">
            {pending.map((row) => (
              <li
                key={row.orderId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 p-3"
              >
                <div className="flex items-center gap-2">
                  <AlertTriangle className="size-4 text-[#E0A100]" aria-hidden="true" />
                  <span className="text-sm font-semibold text-foreground">{row.orderId}</span>
                  <span className="text-xs text-muted-foreground">
                    {row.clientName ?? 'Cliente não informado'} · {row.status}
                  </span>
                </div>
                <span className="text-xs font-semibold text-muted-foreground">
                  {row.value !== undefined ? formatBRL(row.value) : 'Sem oferta aceita'}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  )
}

/** Painel do parceiro: aba/seção "Ofertas recebidas" + "Meus pagamentos". */
export function PartnerOffersPanel() {
  const [tab, setTab] = useState<'ofertas' | 'pagamentos'>('ofertas')
  const offersTabProps = { role: 'tab', 'aria-selected': tab === 'ofertas' } as const
  const paymentsTabProps = { role: 'tab', 'aria-selected': tab === 'pagamentos' } as const
  const ctx = currentAccessContext()

  return (
    <section aria-label="Ofertas e pagamentos do parceiro" className="space-y-3">
      <div role="tablist" aria-label="Seções do parceiro" className="flex gap-2">
        <Button
          type="button"
          size="sm"
          variant={tab === 'ofertas' ? 'default' : 'outline'}
          {...offersTabProps}
          onClick={() => setTab('ofertas')}
        >
          <UserRound className="mr-1 size-4" aria-hidden="true" />
          Ofertas recebidas
        </Button>
        <Button
          type="button"
          size="sm"
          variant={tab === 'pagamentos' ? 'default' : 'outline'}
          {...paymentsTabProps}
          onClick={() => setTab('pagamentos')}
        >
          <HandCoins className="mr-1 size-4" aria-hidden="true" />
          Meus pagamentos
        </Button>
      </div>
      <div role="tabpanel">
        {tab === 'ofertas' ? (
          <PartnerOffersSection />
        ) : (
          <PartnerPaymentsSection key={`payments-${ctx.technicianId ?? 'none'}`} />
        )}
      </div>
    </section>
  )
}
