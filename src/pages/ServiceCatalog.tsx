import { useCallback, useEffect, useMemo, useState } from 'react'
import { Loader2, Plus, Search } from 'lucide-react'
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
import { ASSET_TYPE_OPTIONS } from '@/services/assetService'
import { assetTypeLabel, AssetTypeBadge } from './AssetShared'
import { serviceCatalogService, type ServiceCatalogItem } from '@/services/serviceCatalogService'
import { useProfile } from '@/contexts/ProfileContext'
import { useToast } from '@/hooks/use-toast'
import { ServiceCatalogDialog } from './ServiceCatalogDialog'

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

/** Página "Catálogo de Serviços": tipos de serviço com busca, filtro e edição. */
export function ServiceCatalogPage() {
  const [catalog, setCatalog] = useState<ServiceCatalogItem[] | null>(null)
  const [query, setQuery] = useState('')
  const [skillFilter, setSkillFilter] = useState<string>('todas')
  const [statusFilter, setStatusFilter] = useState<string>('ativos')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<ServiceCatalogItem | undefined>(undefined)
  const [loadError, setLoadError] = useState('')
  const { profile } = useProfile()
  const { toast } = useToast()

  const canWrite = profile === 'gestor' || profile === 'lider'

  const reload = useCallback(async () => {
    setLoadError('')
    try {
      const list = await serviceCatalogService.list()
      setCatalog(list)
    } catch {
      setCatalog((prev) => prev ?? [])
      setLoadError(
        'Erro ao carregar o catálogo de serviços. Verifique a conexão e tente novamente.',
      )
    }
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const filtered = useMemo(() => {
    const term = normalize(query.trim())
    return (catalog ?? [])
      .filter((item) => (statusFilter === 'arquivados' ? item.archived : !item.archived))
      .filter((item) => skillFilter === 'todas' || item.requiredSkill === skillFilter)
      .filter((item) => {
        if (!term) return true
        const haystack = normalize(
          [item.name, item.description, item.requiredSkill, ...item.typicalParts].join(' '),
        )
        return haystack.includes(term)
      })
      .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'))
  }, [catalog, query, skillFilter, statusFilter])

  async function handleArchive(item: ServiceCatalogItem) {
    try {
      await serviceCatalogService.setArchived(item.id, !item.archived)
      toast({
        title: item.archived ? 'Tipo de serviço reativado.' : 'Tipo de serviço arquivado.',
      })
      await reload()
    } catch (error) {
      toast({
        title: 'Não foi possível atualizar o tipo de serviço.',
        description: error instanceof Error ? error.message : undefined,
        variant: 'destructive',
      })
    }
  }

  if (catalog === null) {
    return (
      <div className="flex min-h-[40dvh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 size-5 animate-spin" aria-hidden="true" />
        Carregando catálogo…
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Catálogo de Serviços
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Tipos de serviço prestado pela Condutiva, com duração, habilidade, peças e checklist de
            execução.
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
            Novo tipo de serviço
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 lg:items-end">
          <div className="grid gap-1.5 lg:col-span-2">
            <Label htmlFor="service-search">Buscar</Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="service-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Nome, descrição, habilidade ou peça típica"
                className="pl-9"
              />
            </div>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="service-skill-filter">Habilidade exigida</Label>
            <Select value={skillFilter} onValueChange={setSkillFilter}>
              <SelectTrigger id="service-skill-filter">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="todas">Todas as habilidades</SelectItem>
                {ASSET_TYPE_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {assetTypeLabel[option]}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {canWrite && (
            <div className="grid gap-1.5 sm:col-span-2 lg:col-span-1">
              <Label htmlFor="service-status-filter">Situação</Label>
              <Select value={statusFilter} onValueChange={setStatusFilter}>
                <SelectTrigger id="service-status-filter">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="ativos">Ativos</SelectItem>
                  <SelectItem value="arquivados">Arquivados</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}
        </CardContent>
      </Card>

      {loadError && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
          role="alert"
        >
          <span>
            Erro ao carregar o catálogo de serviços. Verifique a conexão e tente novamente.
          </span>
          <Button size="sm" variant="outline" onClick={() => void reload()}>
            Tentar novamente
          </Button>
        </div>
      )}

      {!loadError && filtered.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <p className="font-medium text-foreground">Nenhum tipo de serviço encontrado</p>
            <p className="max-w-md text-sm text-muted-foreground">
              {statusFilter === 'arquivados'
                ? 'Nenhum tipo de serviço está arquivado neste momento.'
                : 'Ajuste a busca ou os filtros para encontrar o tipo de serviço desejado.'}
            </p>
          </CardContent>
        </Card>
      ) : (
        <ul
          className="grid gap-4 md:grid-cols-2 xl:grid-cols-3"
          aria-label="Lista de tipos de serviço"
        >
          {filtered.map((item) => (
            <li key={item.id}>
              <Card className="flex h-full flex-col transition-shadow hover:shadow-md">
                <CardContent className="flex h-full flex-col gap-3 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <h2 className="font-medium text-foreground">{item.name}</h2>
                    <AssetTypeBadge type={item.requiredSkill} />
                  </div>

                  <p className="text-sm text-muted-foreground">{item.description}</p>

                  <dl className="mt-auto grid gap-1 text-sm">
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Duração padrão</dt>
                      <dd className="text-right text-foreground">{item.defaultDurationHours} h</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Checklist</dt>
                      <dd className="text-right text-foreground">
                        {item.steps.length} passo{item.steps.length === 1 ? '' : 's'}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-muted-foreground">Peças típicas</dt>
                      <dd className="truncate text-right text-foreground">
                        {item.typicalParts.length > 0
                          ? item.typicalParts.slice(0, 3).join(', ')
                          : '—'}
                      </dd>
                    </div>
                  </dl>

                  <div className="flex flex-wrap items-center gap-2 pt-2">
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        setEditing(item)
                        setDialogOpen(true)
                      }}
                    >
                      Ver detalhe
                    </Button>
                    {canWrite && (
                      <Button size="sm" variant="ghost" onClick={() => void handleArchive(item)}>
                        {item.archived ? 'Reativar' : 'Arquivar'}
                      </Button>
                    )}
                    {item.archived && (
                      <span className="rounded-full border border-[#DFE3D4] bg-[#F5F7EF] px-2 py-0.5 text-[0.625rem] font-semibold uppercase tracking-wide text-[#6B6B6B]">
                        Arquivado
                      </span>
                    )}
                  </div>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}

      <p className="text-sm text-muted-foreground" aria-live="polite">
        {filtered.length} de {catalog.length} tipos de serviço
        {(query.trim() || skillFilter !== 'todas' || statusFilter !== 'ativos') && ' (filtrado)'}
      </p>

      <ServiceCatalogDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        item={editing}
        readOnly={!canWrite}
        onSaved={() => {
          void reload()
        }}
      />
    </div>
  )
}
