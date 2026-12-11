import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Loader2, Plus, QrCode, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { ASSET_TYPE_OPTIONS } from '@/data/exampleData'
import { assetService, type AssetView } from '@/services/assetService'
import { useProfile } from '@/contexts/ProfileContext'
import { AssetFormDialog } from './AssetFormDialog'
import { AssetTypeBadge } from './AssetShared'
import { AssetQrDialog } from './AssetQrDialog'
import { formatDate } from '@/components/dashboard/DashboardPrimitives'

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** Lista de ativos Condutiva instalados em clientes/plantas. */
export function AssetsPage() {
  const [assets, setAssets] = useState<AssetView[] | null>(null)
  const [query, setQuery] = useState('')
  const [typeFilter, setTypeFilter] = useState<string>('todas')
  const [plantFilter, setPlantFilter] = useState<string>('todas')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<AssetView | undefined>(undefined)
  const [qrAsset, setQrAsset] = useState<AssetView | undefined>(undefined)
  const [loadError, setLoadError] = useState('')
  const { profile } = useProfile()

  const canWrite = profile === 'gestor' || profile === 'lider'

  const loadAssets = useCallback(async () => {
    setLoadError('')
    try {
      setAssets(await assetService.list())
    } catch {
      setAssets((prev) => prev ?? [])
      setLoadError('Não foi possível carregar os ativos. Verifique a conexão e tente novamente.')
    }
  }, [])

  useEffect(() => {
    void loadAssets()
  }, [loadAssets])

  const plantOptions = useMemo(() => {
    const seen = new Map<string, string>()
    for (const asset of assets ?? []) {
      if (!seen.has(asset.plantId))
        seen.set(asset.plantId, `${asset.clientName} — ${asset.plantName}`)
    }
    return Array.from(seen, ([plantId, label]) => ({ plantId, label })).sort((a, b) =>
      a.label.localeCompare(b.label, 'pt-BR'),
    )
  }, [assets])

  const filtered = useMemo(() => {
    const term = normalize(query.trim())
    return (assets ?? [])
      .filter((asset) => typeFilter === 'todas' || asset.type === typeFilter)
      .filter((asset) => plantFilter === 'todas' || asset.plantId === plantFilter)
      .filter((asset) => {
        if (!term) return true
        const haystack = normalize(
          [
            asset.serialNumber,
            asset.model,
            asset.clientName,
            asset.plantName,
            asset.programVersion ?? '',
            asset.installationPoint ?? '',
          ].join(' '),
        )
        return haystack.includes(term)
      })
      .sort((a, b) => {
        const byClient = a.clientName.localeCompare(b.clientName, 'pt-BR')
        return byClient !== 0 ? byClient : a.model.localeCompare(b.model, 'pt-BR')
      })
  }, [assets, query, typeFilter, plantFilter])

  if (assets === null) {
    return (
      <div className="flex min-h-[40dvh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 size-5 animate-spin" aria-hidden="true" />
        Carregando ativos…
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Ativos</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Equipamentos Condutiva instalados nos clientes, com histórico de ordens de serviço.
          </p>
        </div>
        {canWrite && (
          <Button
            onClick={() => {
              setEditing(undefined)
              setDialogOpen(true)
            }}
          >
            <Plus className="mr-2 size-4" aria-hidden="true" />
            Novo ativo
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end">
          <div className="grid gap-1.5 lg:col-span-2">
            <Label htmlFor="asset-search">Buscar</Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="asset-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Nº de série, modelo, cliente ou planta"
                className="pl-9"
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="asset-type-filter">Tipo</Label>
            <Select value={typeFilter} onValueChange={setTypeFilter}>
              <SelectTrigger id="asset-type-filter">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todos os tipos</SelectItem>
                {ASSET_TYPE_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="asset-plant-filter">Cliente / planta</Label>
            <Select value={plantFilter} onValueChange={setPlantFilter}>
              <SelectTrigger id="asset-plant-filter">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as plantas</SelectItem>
                {plantOptions.map((option) => (
                  <SelectItem key={option.plantId} value={option.plantId}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </CardContent>
      </Card>

      {loadError && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
          role="alert"
        >
          <span>Erro ao carregar os ativos. Verifique a conexão e tente novamente.</span>
          <Button size="sm" variant="outline" onClick={() => void loadAssets()}>
            Tentar novamente
          </Button>
        </div>
      )}

      {!loadError && filtered.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <p className="font-medium text-foreground">Nenhum ativo encontrado</p>
            <p className="max-w-md text-sm text-muted-foreground">
              {assets.length === 0
                ? 'Cadastre o primeiro equipamento Condutiva instalado em um cliente.'
                : 'Ajuste a busca ou os filtros para encontrar o ativo desejado.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3" aria-label="Lista de ativos">
          {filtered.map((asset) => (
            <li key={asset.id}>
              <Card className="flex h-full flex-col transition-shadow hover:shadow-md">
                <CardContent className="flex h-full flex-col gap-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">
                        <Link to={`/ativos/${asset.id}`} className="text-[#4D7C0F] hover:underline">
                          {asset.model}
                        </Link>
                      </p>
                      <p className="truncate text-sm text-muted-foreground">
                        Nº de série {asset.serialNumber}
                      </p>
                    </div>
                    <AssetTypeBadge type={asset.type} />
                  </div>

                  <dl className="grid gap-1 text-sm">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Cliente / planta</dt>
                      <dd className="truncate text-right text-foreground">
                        {asset.clientName} — {asset.plantName}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Instalação</dt>
                      <dd className="text-right text-foreground">
                        {formatDate(asset.installedAt)}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Garantia até</dt>
                      <dd className="text-right text-foreground">
                        {asset.warrantyUntil ? formatDate(asset.warrantyUntil) : '—'}
                      </dd>
                    </div>
                    {asset.type === 'Sensor de Umidade' && asset.installationPoint && (
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">Ponto de instalação</dt>
                        <dd className="truncate text-right text-foreground">
                          {asset.installationPoint}
                        </dd>
                      </div>
                    )}
                    {asset.programVersion && (
                      <div className="flex justify-between gap-2">
                        <dt className="text-muted-foreground">Versão do programa</dt>
                        <dd className="truncate text-right text-foreground">
                          {asset.programVersion}
                        </dd>
                      </div>
                    )}
                  </dl>

                  <div className="mt-auto flex flex-wrap items-center gap-2 pt-2">
                    <Button asChild size="sm" variant="outline">
                      <Link to={`/ativos/${asset.id}`}>
                        <QrCode className="mr-2 size-4" aria-hidden="true" />
                        Abrir ativo
                      </Link>
                    </Button>
                    {canWrite && (
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => {
                          setEditing(asset)
                          setDialogOpen(true)
                        }}
                      >
                        Editar
                      </Button>
                    )}
                    <Button size="sm" variant="ghost" onClick={() => setQrAsset(asset)}>
                      QR code
                    </Button>
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <p className="text-sm text-muted-foreground" aria-live="polite">
        {filtered.length} de {assets.length} {assets.length === 1 ? 'ativo' : 'ativos'}
        {(query.trim() || typeFilter !== 'todas' || plantFilter !== 'todas') && ' (filtrado)'}
      </p>

      <AssetFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        asset={editing}
        onSaved={() => {
          void (async () => {
            try {
              setAssets(await assetService.list())
            } catch {
              // mantém a lista atual em caso de falha
            }
          })()
        }}
      />

      <AssetQrDialog asset={qrAsset} onClose={() => setQrAsset(undefined)} />
    </div>
  )
}
