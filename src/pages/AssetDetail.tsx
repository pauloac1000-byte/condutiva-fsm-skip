import { useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ArrowLeft, CalendarClock, MapPin, QrCode, User } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Separator } from '@/components/ui/separator'
import { assetService, type AssetOrderItem, type AssetView } from '@/services/assetService'
import { useProfile } from '@/contexts/ProfileContext'
import { formatDate } from '@/components/dashboard/DashboardPrimitives'
import { StatusBadge, PriorityBadge } from '@/components/dashboard/DashboardPrimitives'
import { AssetFormDialog } from './AssetFormDialog'
import { AssetTypeBadge, assetTypeLabel } from './AssetShared'
import { assetUrl } from './AssetQrDialog'

/** Cabeçalho de seção dentro da página do ativo. */
function SectionTitle({ children }: { children: React.ReactNode }) {
  return (
    <h2 className="text-sm font-semibold uppercase tracking-wide text-muted-foreground">
      {children}
    </h2>
  )
}

/** Linha de dado rotulada. */
function InfoRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex flex-wrap justify-between gap-2 py-1.5">
      <span className="text-sm text-muted-foreground">{label}</span>
      <span className="text-right text-sm font-medium text-foreground">{value}</span>
    </div>
  )
}

/** Página de um ativo: dados completos, QR code e linha do tempo de OS. */
export function AssetDetailPage() {
  const { id } = useParams<{ id: string }>()
  const { profile } = useProfile()
  const [asset, setAsset] = useState<AssetView | null>(null)
  const [timeline, setTimeline] = useState<AssetOrderItem[] | null>(null)
  const [error, setError] = useState('')
  const [editOpen, setEditOpen] = useState(false)

  const canWrite = profile === 'gestor' || profile === 'lider'

  useEffect(() => {
    let cancelled = false
    setError('')
    setAsset(null)
    setTimeline(null)
    void (async () => {
      if (!id) return
      try {
        const [loaded, orderItems] = await Promise.all([
          assetService.get(id),
          assetService.getTimeline(id),
        ])
        if (cancelled) return
        setAsset(loaded)
        setTimeline(orderItems)
      } catch (err) {
        if (!cancelled) {
          setError(err instanceof Error ? err.message : 'Não foi possível carregar o ativo.')
        }
      }
    })()
    return () => {
      cancelled = true
    }
  }, [id])

  async function refresh() {
    if (!id) return
    try {
      const [loaded, orderItems] = await Promise.all([
        assetService.get(id),
        assetService.getTimeline(id),
      ])
      setAsset(loaded)
      setTimeline(orderItems)
    } catch {
      // mantém os dados atuais em caso de falha
    }
  }

  if (error) {
    return (
      <div className="space-y-4">
        <Button asChild variant="ghost" size="sm">
          <Link to="/ativos">
            <ArrowLeft className="mr-2 size-4" aria-hidden="true" />
            Voltar para Ativos
          </Link>
        </Button>
        <Card>
          <CardContent className="py-12 text-center" role="alert">
            <p className="font-medium text-foreground">Não foi possível abrir o ativo</p>
            <p className="mt-1 text-sm text-muted-foreground">{error}</p>
          </CardContent>
        </Card>
      </div>
    )
  }

  if (!asset || timeline === null) {
    return (
      <div className="flex min-h-[40dvh] items-center justify-center text-muted-foreground">
        Carregando ativo…
      </div>
    )
  }

  const url = assetUrl(asset.id)
  const timelineEmpty = timeline.length === 0

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Button asChild variant="ghost" size="sm">
          <Link to="/ativos">
            <ArrowLeft className="mr-2 size-4" aria-hidden="true" />
            Voltar para Ativos
          </Link>
        </Button>
        {canWrite && (
          <Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
            Editar ativo
          </Button>
        )}
      </div>

      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">{asset.model}</h1>
            <AssetTypeBadge type={asset.type} />
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Nº de série {asset.serialNumber} · {asset.clientName} — {asset.plantName}
          </p>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="text-base">Dados do ativo</CardTitle>
          </CardHeader>
          <CardContent className="divide-y divide-border/60">
            <div>
              <InfoRow label="Tipo" value={assetTypeLabel[asset.type]} />
              <InfoRow label="Modelo e variante" value={asset.model} />
              <InfoRow label="Número de série" value={asset.serialNumber} />
              <InfoRow
                label="Cliente / planta"
                value={`${asset.clientName} — ${asset.plantName}`}
              />
              <InfoRow label="Data de instalação" value={formatDate(asset.installedAt)} />
              <InfoRow
                label="Fim de garantia"
                value={asset.warrantyUntil ? formatDate(asset.warrantyUntil) : '—'}
              />
              <InfoRow label="Versão do programa" value={asset.programVersion ?? '—'} />
            </div>
            {asset.type === 'Sensor de Umidade' && (
              <>
                <div className="pt-3">
                  <InfoRow label="Ponto de instalação" value={asset.installationPoint ?? '—'} />
                  <InfoRow
                    label="Ligado ao controlador"
                    value={
                      asset.controllerId ? (
                        <Link
                          to={`/ativos/${asset.controllerId}`}
                          className="text-[#4D7C0F] hover:underline"
                        >
                          {asset.controllerName ?? asset.controllerId}
                        </Link>
                      ) : (
                        '—'
                      )
                    }
                  />
                </div>
              </>
            )}
            {asset.notes && (
              <div className="pt-3">
                <InfoRow label="Observações" value={asset.notes} />
              </div>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="text-base flex items-center gap-2">
              <QrCode className="size-4" aria-hidden="true" />
              QR code do ativo
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col items-center gap-3">
            <div className="rounded-lg bg-white p-3">
              <QRCodeSVG
                value={url}
                size={160}
                marginSize={2}
                aria-label={`QR code do ativo ${asset.model}, número de série ${asset.serialNumber}`}
              />
            </div>
            <p className="max-w-full break-all text-center text-xs text-muted-foreground">{url}</p>
            <p className="text-center text-xs text-muted-foreground">
              Escanear o código abre esta página no sistema.
            </p>
          </CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Linha do tempo — ordens de serviço</CardTitle>
          <p className="text-sm text-muted-foreground">
            Todas as OS já feitas neste ativo, em ordem cronológica.
          </p>
        </CardHeader>
        <CardContent>
          {timelineEmpty ? (
            <p className="py-6 text-center text-sm text-muted-foreground">
              Nenhuma ordem de serviço registrada para este ativo ainda.
            </p>
          ) : (
            <ol
              className="relative space-y-6 border-l border-border pl-6"
              aria-label="Linha do tempo de ordens de serviço"
            >
              {timeline.map((item) => (
                <li key={item.id} className="relative">
                  <span
                    className="absolute -left-[31px] top-1.5 size-2.5 rounded-full border-2 border-background bg-[#B9D232]"
                    aria-hidden="true"
                  />
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium text-foreground">{item.id}</span>
                    <StatusBadge status={item.status} />
                    <PriorityBadge priority={item.priority} />
                    {typeof item.value === 'number' && (
                      <span className="text-sm text-muted-foreground">
                        {item.value.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })}
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-sm text-foreground">{item.description}</p>
                  <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                    <span className="inline-flex items-center gap-1">
                      <CalendarClock className="size-3.5" aria-hidden="true" />
                      Aberta em {formatDate(item.openedAt)}
                    </span>
                    {item.technicianName && (
                      <span className="inline-flex items-center gap-1">
                        <User className="size-3.5" aria-hidden="true" />
                        {item.technicianName}
                      </span>
                    )}
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="size-3.5" aria-hidden="true" />
                      {item.location}
                    </span>
                  </div>
                </li>
              ))}
            </ol>
          )}
        </CardContent>
      </Card>

      <AssetFormDialog
        open={editOpen}
        onOpenChange={setEditOpen}
        asset={asset}
        onSaved={() => {
          void refresh()
        }}
      />
    </div>
  )
}
