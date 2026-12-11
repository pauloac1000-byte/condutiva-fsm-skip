import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Building2, MapPin, Plus } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { ClientFormDialog, PlantFormDialog } from '@/pages/ClientForms'
import { clientService, type Client, type Plant } from '@/services/clientService'
import { cn } from '@/lib/utils'

interface ClientsPageProps {
  onDataChanged?: () => void
}

export default function ClientsPage({ onDataChanged }: ClientsPageProps) {
  const [clients, setClients] = useState<Client[]>([])
  const [plants, setPlants] = useState<Plant[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [clientDialogOpen, setClientDialogOpen] = useState(false)
  const [plantDialogOpen, setPlantDialogOpen] = useState(false)
  const [plantDefaultClient, setPlantDefaultClient] = useState<string | undefined>(undefined)
  const [error, setError] = useState<string | null>(null)

  const loadData = useCallback(async () => {
    try {
      const [clientList, plantList] = await Promise.all([
        clientService.list(),
        clientService.listPlants(),
      ])
      setClients(clientList)
      setPlants(plantList)
      setError(null)
    } catch {
      setError('Não foi possível carregar os clientes.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  function handleSaved() {
    setLoading(true)
    loadData()
    onDataChanged?.()
  }

  const filteredClients = useMemo(() => {
    const term = search
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
    if (!term) return clients
    return clients.filter((client) =>
      [client.name, client.cnpj, client.erpCode, client.segment, client.city, client.state]
        .join(' ')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .includes(term),
    )
  }, [clients, search])

  const plantsByClient = useMemo(() => {
    const map = new Map<string, Plant[]>()
    for (const plant of plants) {
      const list = map.get(plant.clientId) ?? []
      list.push(plant)
      map.set(plant.clientId, list)
    }
    return map
  }, [plants])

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
            Clientes
          </h1>
          <p className="text-sm text-muted-foreground">
            Cadastro de empresas e das plantas (unidades) onde a Condutiva atende.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            onClick={() => {
              setPlantDefaultClient(undefined)
              setPlantDialogOpen(true)
            }}
          >
            <MapPin className="size-4" aria-hidden="true" />
            Nova planta
          </Button>
          <Button
            onClick={() => {
              setClientDialogOpen(true)
            }}
          >
            <Plus className="size-4" aria-hidden="true" />
            Novo cliente
          </Button>
        </div>
      </div>

      <div className="max-w-md">
        <label htmlFor="client-search" className="sr-only">
          Buscar cliente por nome, CNPJ, código ERP, segmento ou cidade
        </label>
        <Input
          id="client-search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Buscar por nome, CNPJ, código ERP, segmento ou cidade…"
          type="search"
        />
      </div>

      {error && (
        <div
          className="flex flex-wrap items-center gap-3 rounded-md bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
          role="alert"
        >
          <span>Erro ao carregar os clientes. Verifique a conexão e tente novamente.</span>
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setLoading(true)
              loadData()
            }}
          >
            Tentar novamente
          </Button>
        </div>
      )}

      {loading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {Array.from({ length: 4 }).map((_, index) => (
            <Card key={index}>
              <CardHeader className="pb-3">
                <Skeleton className="h-5 w-2/3" />
                <Skeleton className="h-4 w-1/3" />
              </CardHeader>
              <CardContent className="space-y-2">
                <Skeleton className="h-4 w-full" />
                <Skeleton className="h-4 w-4/5" />
                <Skeleton className="h-4 w-3/5" />
              </CardContent>
            </Card>
          ))}
        </div>
      ) : !error && filteredClients.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <Building2 className="size-10 text-muted-foreground" aria-hidden="true" />
            <p className="font-medium text-foreground">
              {search ? 'Nenhum cliente encontrado para a busca.' : 'Nenhum cliente cadastrado.'}
            </p>
            {!search && (
              <p className="text-sm text-muted-foreground">
                Comece cadastrando a primeira empresa.
              </p>
            )}
            {!search && (
              <Button onClick={() => setClientDialogOpen(true)}>
                <Plus className="size-4" aria-hidden="true" />
                Novo cliente
              </Button>
            )}
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {filteredClients.map((client) => {
            const clientPlants = plantsByClient.get(client.id) ?? []
            return (
              <Card key={client.id} className="flex flex-col">
                <CardHeader className="pb-3">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <CardTitle className="text-base leading-snug">{client.name}</CardTitle>
                    <Badge
                      variant="outline"
                      className={cn(
                        client.status === 'Ativo'
                          ? 'border-[#B9D232]/40 bg-[#B9D232]/10 text-[#4D7C0F]'
                          : 'border-border text-muted-foreground',
                      )}
                    >
                      {client.status}
                    </Badge>
                  </div>
                  <p className="text-xs text-muted-foreground">
                    CNPJ {client.cnpj} · ERP M8 {client.erpCode}
                  </p>
                </CardHeader>
                <CardContent className="flex flex-1 flex-col gap-3">
                  <dl className="grid gap-1 text-sm">
                    <div className="flex gap-1.5">
                      <dt className="text-muted-foreground">Segmento:</dt>
                      <dd className="font-medium text-foreground">{client.segment}</dd>
                    </div>
                    <div className="flex gap-1.5">
                      <dt className="text-muted-foreground">Cidade:</dt>
                      <dd className="font-medium text-foreground">
                        {client.city} / {client.state}
                      </dd>
                    </div>
                    <div className="flex gap-1.5">
                      <dt className="text-muted-foreground">Contato:</dt>
                      <dd className="font-medium text-foreground">
                        {client.contact} · {client.phone}
                      </dd>
                    </div>
                  </dl>

                  <div className="mt-auto space-y-2 border-t pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                        Plantas ({clientPlants.length})
                      </h3>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-7 gap-1 px-2 text-xs"
                        onClick={() => {
                          setPlantDefaultClient(client.id)
                          setPlantDialogOpen(true)
                        }}
                      >
                        <Plus className="size-3.5" aria-hidden="true" />
                        Adicionar planta
                      </Button>
                    </div>
                    {clientPlants.length === 0 ? (
                      <p className="text-xs text-muted-foreground">
                        Nenhuma planta cadastrada para este cliente.
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {clientPlants.map((plant) => (
                          <li
                            key={plant.id}
                            className="rounded-lg border bg-muted/40 p-2.5 text-xs leading-relaxed"
                          >
                            <p className="font-semibold text-foreground">{plant.name}</p>
                            <p className="text-muted-foreground">
                              {plant.address} — {plant.city}/{plant.state}
                            </p>
                            <p className="text-muted-foreground">Acesso: {plant.accessHours}</p>
                            <p className="text-muted-foreground">
                              Segurança: {plant.securityRequirements}
                            </p>
                            {typeof plant.latitude === 'number' &&
                              typeof plant.longitude === 'number' && (
                                <p className="text-muted-foreground">
                                  Coordenadas: {plant.latitude.toFixed(4)},{' '}
                                  {plant.longitude.toFixed(4)}
                                </p>
                              )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </CardContent>
              </Card>
            )
          })}
        </div>
      )}

      <ClientFormDialog
        open={clientDialogOpen}
        onOpenChange={setClientDialogOpen}
        onSaved={handleSaved}
      />
      <PlantFormDialog
        open={plantDialogOpen}
        onOpenChange={setPlantDialogOpen}
        clients={clients}
        defaultClientId={plantDefaultClient}
        onSaved={handleSaved}
      />
    </div>
  )
}
