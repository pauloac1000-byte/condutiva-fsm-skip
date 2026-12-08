import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle,
  ArrowLeft,
  BadgeCheck,
  Building2,
  ChevronRight,
  Handshake,
  MapPin,
  Plus,
  X,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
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
import { Skeleton } from '@/components/ui/skeleton'
import { useProfile } from '@/contexts/ProfileContext'
import { cn } from '@/lib/utils'
import { useToast } from '@/hooks/use-toast'
import {
  partnerNetworkService,
  type CoverageItem,
  type PartnerStage,
  type PartnerWithStatus,
} from '@/services/partnerNetworkService'
import { EQUIPMENT_TYPES } from '@/services/partnerNetworkData'

/** UFs agrupadas por região, para o quadro de cobertura (27 no total). */
const UF_REGIONS: Array<{ region: string; ufs: string[] }> = [
  {
    region: 'Norte',
    ufs: ['AC', 'AP', 'AM', 'PA', 'RO', 'RR', 'TO'],
  },
  {
    region: 'Nordeste',
    ufs: ['AL', 'BA', 'CE', 'MA', 'PB', 'PE', 'PI', 'RN', 'SE'],
  },
  {
    region: 'Centro-Oeste',
    ufs: ['DF', 'GO', 'MT', 'MS'],
  },
  {
    region: 'Sudeste',
    ufs: ['ES', 'MG', 'RJ', 'SP'],
  },
  {
    region: 'Sul',
    ufs: ['PR', 'RS', 'SC'],
  },
]

const EXPIRY_BADGE: Record<'ok' | 'vencendo' | 'vencida', { label: string; className: string }> = {
  ok: {
    label: 'Válido',
    className: 'border-emerald-200 bg-emerald-50 text-emerald-700',
  },
  vencendo: {
    label: 'Vencendo',
    className: 'border-amber-200 bg-amber-50 text-amber-700',
  },
  vencida: {
    label: 'Vencida',
    className: 'border-red-200 bg-red-50 text-red-700',
  },
}

function ExpiryBadge({
  item,
}: {
  item: { label: string; expiresAt: string; state: 'ok' | 'vencendo' | 'vencida' }
}) {
  const badge = EXPIRY_BADGE[item.state]
  const days = Math.round(
    (new Date(`${item.expiresAt}T00:00:00`).getTime() -
      new Date(new Date().toDateString()).getTime()) /
      86400000,
  )
  const suffix =
    item.state === 'ok'
      ? ''
      : item.state === 'vencida'
        ? ` (venceu há ${Math.abs(days)} d)`
        : ` (${days} d)`
  return (
    <Badge variant="outline" className={cn('gap-1 font-medium', badge.className)}>
      <BadgeCheck className="size-3" aria-hidden="true" />
      {item.label}
      {suffix}
    </Badge>
  )
}

function TrailProgress({ progress }: { progress: { done: number; total: number } }) {
  const pct = progress.total === 0 ? 0 : Math.round((progress.done / progress.total) * 100)
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium text-foreground">
          Trilha de treinamento ({progress.done}/{progress.total})
        </span>
        <span className="text-muted-foreground">{pct}%</span>
      </div>
      <div
        role="progressbar"
        aria-valuenow={pct}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label="Progresso da trilha de treinamento"
        className="h-2 w-full overflow-hidden rounded-full bg-muted"
      >
        <div
          className="h-full rounded-full bg-[#4D7C0F] transition-all motion-reduce:transition-none"
          style={{ width: `${pct}%` }}
        />
      </div>
    </div>
  )
}

function IndicatePartnerDialog({
  open,
  onOpenChange,
  onCreated,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  onCreated: () => void
}) {
  const { toast } = useToast()
  const { user } = useProfile()
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [form, setForm] = useState({
    name: '',
    company: '',
    email: '',
    phone: '',
    baseCity: '',
    uf: '',
    equipmentTypes: [] as string[],
  })

  useEffect(() => {
    if (open) {
      setForm({
        name: '',
        company: '',
        email: '',
        phone: '',
        baseCity: '',
        uf: '',
        equipmentTypes: [],
      })
      setError(null)
    }
  }, [open])

  const ufOptions = useMemo(
    () => partnerNetworkService.BR_UFS.map((uf) => ({ value: uf, label: uf })),
    [],
  )

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await partnerNetworkService.create(
        {
          name: form.name,
          company: form.company,
          email: form.email,
          phone: form.phone,
          baseCity: form.baseCity,
          states: form.uf ? [form.uf] : [],
          equipmentTypes: form.equipmentTypes as never[],
          documents: [],
          certifications: [],
        },
        user?.name ?? 'Comercial',
      )
      toast({ title: 'Parceiro indicado com sucesso.' })
      onOpenChange(false)
      onCreated()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao indicar o parceiro.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>Indicar parceiro</DialogTitle>
          <DialogDescription>
            O parceiro entra no funil na etapa “Indicado”, aguardando o contato inicial do
            Comercial.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="partner-name">Nome do contato *</Label>
            <Input
              id="partner-name"
              value={form.name}
              onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
              placeholder="Nome e sobrenome"
              autoComplete="off"
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="partner-company">Empresa *</Label>
            <Input
              id="partner-company"
              value={form.company}
              onChange={(e) => setForm((f) => ({ ...f, company: e.target.value }))}
              placeholder="Razão social ou nome fantasia"
              autoComplete="off"
              required
            />
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="partner-email">E-mail *</Label>
              <Input
                id="partner-email"
                type="email"
                value={form.email}
                onChange={(e) => setForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="contato@empresa.com.br"
                autoComplete="off"
                required
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="partner-phone">Telefone</Label>
              <Input
                id="partner-phone"
                type="tel"
                value={form.phone}
                onChange={(e) => setForm((f) => ({ ...f, phone: e.target.value }))}
                placeholder="(00) 00000-0000"
                autoComplete="off"
              />
            </div>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="partner-city">Cidade base</Label>
              <Input
                id="partner-city"
                value={form.baseCity}
                onChange={(e) => setForm((f) => ({ ...f, baseCity: e.target.value }))}
                placeholder="Cidade do parceiro"
                autoComplete="off"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="partner-uf">UF de atuação *</Label>
              <select
                id="partner-uf"
                value={form.uf}
                onChange={(e) => setForm((f) => ({ ...f, uf: e.target.value }))}
                className="flex h-10 w-full rounded-md border border-input bg-background px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                required
              >
                <option value="">Selecione a UF…</option>
                {ufOptions.map((uf) => (
                  <option key={uf.value} value={uf.value}>
                    {uf.label} ({uf.value})
                  </option>
                ))}
              </select>
            </div>
          </div>
          <fieldset className="space-y-2">
            <legend className="text-sm font-medium text-foreground">
              Tipos de equipamento atendidos
            </legend>
            <div className="grid gap-2 sm:grid-cols-2">
              {EQUIPMENT_TYPES.map((equipment) => (
                <label
                  key={equipment}
                  htmlFor={`equipment-${equipment}`}
                  className="flex items-center gap-2 rounded-md border p-2.5 text-sm font-medium has-[[data-state=checked]]:border-[#B9D232] has-[[data-state=checked]]:bg-[#B9D232]/10"
                >
                  <Checkbox
                    id={`equipment-${equipment}`}
                    checked={form.equipmentTypes.includes(equipment)}
                    onCheckedChange={(checked) => {
                      setForm((f) => ({
                        ...f,
                        equipmentTypes: checked
                          ? [...f.equipmentTypes, equipment]
                          : f.equipmentTypes.filter((item) => item !== equipment),
                      }))
                    }}
                  />
                  {equipment}
                </label>
              ))}
            </div>
          </fieldset>
          {error && (
            <p
              className="rounded-md bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
              role="alert"
            >
              {error}
            </p>
          )}
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Salvando…' : 'Indicar parceiro'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function PartnerDetailDialog({
  partner,
  onOpenChange,
  onChanged,
}: {
  partner: PartnerWithStatus | null
  onOpenChange: (open: boolean) => void
  onChanged: () => void
}) {
  const { toast } = useToast()
  const { user } = useProfile()
  const [detail, setDetail] = useState<PartnerWithStatus | null>(partner)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setDetail(partner)
    setError(null)
  }, [partner])

  const author = user?.name ?? 'Gestor'

  async function run(action: () => Promise<PartnerWithStatus>) {
    setSaving(true)
    setError(null)
    try {
      setDetail(await action())
      onChanged()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível concluir a operação.')
    } finally {
      setSaving(false)
    }
  }

  function advance(next: PartnerStage, note?: string) {
    if (!detail) return
    void run(() => partnerNetworkService.setStage(detail.id, next, author, note))
  }

  if (!detail) return null
  const isApproved = detail.stage === 'aprovado'

  return (
    <Dialog open={Boolean(partner)} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            {detail.name}
            <Badge variant="outline" className="border-[#B9D232]/40 bg-[#B9D232]/10 text-[#4D7C0F]">
              {partnerNetworkService.stageLabel(detail.stage)}
            </Badge>
          </DialogTitle>
          <DialogDescription>
            {detail.company} · {detail.baseCity || 'Cidade não informada'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-5">
          <section aria-label="Dados de contato" className="space-y-1 text-sm">
            <p>
              <span className="text-muted-foreground">E-mail:</span> {detail.email}
            </p>
            <p>
              <span className="text-muted-foreground">Telefone:</span> {detail.phone || '—'}
            </p>
            <p>
              <span className="text-muted-foreground">UFs de atuação:</span>{' '}
              {detail.states.join(', ')}
            </p>
          </section>

          <section aria-label="Documentos" className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Documentos
            </h3>
            {detail.documentStatus.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhum documento anexado ainda.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {detail.documentStatus.map((doc) => (
                  <ExpiryBadge key={doc.id} item={doc} />
                ))}
              </div>
            )}
          </section>

          <section aria-label="Certificações" className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Certificações
            </h3>
            {detail.certificationStatus.length === 0 ? (
              <p className="text-sm text-muted-foreground">Nenhuma certificação anexada ainda.</p>
            ) : (
              <div className="flex flex-wrap gap-2">
                {detail.certificationStatus.map((cert) => (
                  <ExpiryBadge key={cert.id} item={cert} />
                ))}
              </div>
            )}
          </section>

          <section aria-label="Trilha de treinamento" className="space-y-3">
            <TrailProgress progress={detail.trailProgress} />
            <ul className="space-y-2">
              {detail.trail.map((step) => (
                <li
                  key={step.id}
                  className="flex items-center justify-between gap-3 rounded-lg border p-2.5 text-sm"
                >
                  <span className="flex-1">
                    <span className="block font-medium text-foreground">{step.course}</span>
                    <span className="text-xs text-muted-foreground">{step.equipment}</span>
                  </span>
                  <Checkbox
                    checked={step.done}
                    disabled={saving}
                    onCheckedChange={(checked) => {
                      void run(() =>
                        partnerNetworkService.toggleTrailStep(detail.id, step.id, checked === true),
                      )
                    }}
                    aria-label={`Marcar “${step.course}” (${step.equipment}) como ${
                      step.done ? 'pendente' : 'concluída'
                    }`}
                  />
                </li>
              ))}
            </ul>
          </section>

          <section aria-label="Aprovação" className="space-y-2 rounded-lg border bg-muted/40 p-3">
            {error && (
              <p
                className="rounded-md bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
                role="alert"
              >
                {error}
              </p>
            )}
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1">
                {detail.approvalBlockers.length > 0 ? (
                  <ul className="list-inside list-disc space-y-0.5 text-xs text-destructive">
                    {detail.approvalBlockers.map((blocker) => (
                      <li key={blocker}>{blocker}</li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs font-medium text-emerald-700">
                    Tudo em ordem: documentos, certificações e trilha completos.
                  </p>
                )}
              </div>
              <Button
                type="button"
                disabled={!detail.canApprove || saving || isApproved}
                onClick={() => advance('aprovado', 'Aprovado após revisão do funil.')}
              >
                {isApproved ? 'Já aprovado' : 'Aprovar'}
              </Button>
            </div>
          </section>

          <section aria-label="Histórico do funil" className="space-y-2">
            <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Histórico
            </h3>
            <ol className="space-y-1.5 text-xs text-muted-foreground">
              {detail.history.map((entry, index) => (
                <li key={`${entry.date}-${index}`} className="flex items-center gap-2">
                  <span className="font-medium text-foreground">
                    {partnerNetworkService.stageLabel(entry.to)}
                  </span>
                  <span>
                    {entry.from !== 'entrada'
                      ? `← ${partnerNetworkService.stageLabel(entry.from)}`
                      : ''}
                  </span>
                  <span aria-hidden="true">·</span>
                  <span>{new Date(entry.date).toLocaleDateString('pt-BR')}</span>
                  <span aria-hidden="true">·</span>
                  <span>{entry.author}</span>
                  {entry.note && <span className="italic">— {entry.note}</span>}
                </li>
              ))}
            </ol>
          </section>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function CoverageMap({ items }: { items: CoverageItem[] }) {
  const byUf = useMemo(() => new Map(items.map((item) => [item.uf, item])), [items])
  const covered = items.filter((item) => item.approved > 0).length
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-base">Cobertura por UF</CardTitle>
        <CardDescription>
          {covered} de {items.length} UFs com parceiro aprovado.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {UF_REGIONS.map((group) => (
            <div key={group.region} className="space-y-2 rounded-lg border p-3">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                {group.region}
              </h3>
              <div className="grid grid-cols-5 gap-1.5">
                {group.ufs.map((uf) => {
                  const item = byUf.get(uf)
                  const hasApproved = (item?.approved ?? 0) > 0
                  return (
                    <div
                      key={uf}
                      title={`${item?.label ?? uf}: ${
                        hasApproved
                          ? `${item?.approved} parceiro(s) aprovado(s)`
                          : 'sem parceiro aprovado'
                      }`}
                      className={cn(
                        'flex min-h-11 flex-col items-center justify-center rounded-md border text-center text-[0.6875rem] font-semibold',
                        hasApproved
                          ? 'border-emerald-300 bg-emerald-100 text-emerald-800'
                          : 'border-dashed border-muted-foreground/30 bg-muted/50 text-muted-foreground',
                      )}
                    >
                      <span>{uf}</span>
                      <span className="text-[0.5625rem] font-normal leading-tight">
                        {item?.approved
                          ? `${item.approved} aprov.`
                          : item?.pipeline
                            ? `${item.pipeline} em funil`
                            : 'vazio'}
                      </span>
                    </div>
                  )
                })}
              </div>
            </div>
          ))}
        </div>
        <p className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1.5">
            <span
              className="size-3 rounded border border-emerald-300 bg-emerald-100"
              aria-hidden="true"
            />
            Com parceiro aprovado
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span
              className="size-3 rounded border border-dashed border-muted-foreground/30 bg-muted/50"
              aria-hidden="true"
            />
            Regiões sem parceiro aprovado
          </span>
        </p>
      </CardContent>
    </Card>
  )
}

export default function PartnerNetworkPage() {
  const [partners, setPartners] = useState<PartnerWithStatus[]>([])
  const [coverage, setCoverage] = useState<CoverageItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<PartnerWithStatus | null>(null)
  const [indicateOpen, setIndicateOpen] = useState(false)

  const loadData = useCallback(async () => {
    try {
      const [list, cover] = await Promise.all([
        partnerNetworkService.list(),
        partnerNetworkService.coverage(),
      ])
      setPartners(list)
      setCoverage(cover)
      setError(null)
    } catch {
      setError('Não foi possível carregar a rede de parceiros.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  function handleChanged() {
    setSelected(null)
    loadData()
  }

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 md:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
            <Link to="/">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Voltar ao painel
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
            Rede de Parceiros
          </h1>
          <p className="text-sm text-muted-foreground">
            Funil de entrada de parceiros terceirizados: da indicação à aprovação para receber OS.
          </p>
        </div>
        <Button onClick={() => setIndicateOpen(true)}>
          <Plus className="size-4" aria-hidden="true" />
          Indicar parceiro
        </Button>
      </div>

      {error && (
        <p
          className="rounded-md bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
          role="alert"
        >
          {error}
        </p>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-5">
          {Array.from({ length: 5 }).map((_, index) => (
            <Card key={index}>
              <CardHeader className="pb-2">
                <Skeleton className="h-4 w-2/3" />
              </CardHeader>
              <CardContent className="space-y-2">
                <Skeleton className="h-16 w-full" />
                <Skeleton className="h-16 w-full" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-5">
          {(
            ['indicado', 'documentacao', 'treinamento', 'piloto', 'aprovado'] as PartnerStage[]
          ).map((stage) => {
            const column = partners.filter((partner) => partner.stage === stage)
            return (
              <section
                key={stage}
                aria-label={`Etapa ${partnerNetworkService.stageLabel(stage)}`}
                className="space-y-3 rounded-xl border bg-muted/30 p-3"
              >
                <header className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-semibold text-foreground">
                    {partnerNetworkService.stageLabel(stage)}
                  </h2>
                  <Badge
                    variant="outline"
                    className={cn(
                      stage === 'aprovado'
                        ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                        : 'border-border text-muted-foreground',
                    )}
                  >
                    {column.length}
                  </Badge>
                </header>
                {column.length === 0 ? (
                  <p className="rounded-lg border border-dashed p-3 text-xs text-muted-foreground">
                    Nenhum parceiro nesta etapa.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {column.map((partner) => (
                      <li key={partner.id}>
                        <button
                          type="button"
                          onClick={() => setSelected(partner)}
                          className="w-full rounded-lg border bg-white p-3 text-left shadow-sm transition-colors hover:bg-[#F5F7EF] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4D7C0F] focus-visible:ring-offset-2"
                        >
                          <span className="flex items-center justify-between gap-2">
                            <span className="block truncate text-sm font-semibold text-foreground">
                              {partner.name}
                            </span>
                            <ChevronRight
                              className="size-4 shrink-0 text-muted-foreground"
                              aria-hidden="true"
                            />
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                            {partner.company}
                          </span>
                          <span className="mt-1.5 flex flex-wrap items-center gap-1">
                            <Badge variant="outline" className="text-[0.625rem]">
                              {partner.states.join(', ')}
                            </Badge>
                            {partner.approvalBlockers.length > 0 && (
                              <Badge
                                variant="outline"
                                className="gap-0.5 border-amber-200 bg-amber-50 text-[0.625rem] text-amber-700"
                              >
                                <AlertTriangle className="size-2.5" aria-hidden="true" />
                                {partner.approvalBlockers.length} pendência
                                {partner.approvalBlockers.length > 1 ? 's' : ''}
                              </Badge>
                            )}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            )
          })}
        </div>
      )}

      <CoverageMap items={coverage} />

      <PartnerDetailDialog
        partner={selected}
        onOpenChange={(open) => {
          if (!open) setSelected(null)
        }}
        onChanged={handleChanged}
      />
      <IndicatePartnerDialog
        open={indicateOpen}
        onOpenChange={setIndicateOpen}
        onCreated={loadData}
      />
    </div>
  )
}
