import { useEffect, useMemo, useState } from 'react'
import {
  ArrowDownUp,
  ClipboardList,
  Loader2,
  PackageSearch,
  Pencil,
  Plus,
  Search,
} from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { useProfile } from '@/contexts/ProfileContext'
import { currentAccessContext } from '@/services/accessControl'
import { useToast } from '@/hooks/use-toast'
import {
  type PartMovement,
  type PartView,
  type StockLocation,
  inventoryService,
  locationById,
} from '@/services/inventoryService'
import { formatCurrency, formatDateTime } from '@/components/dashboard/DashboardPrimitives'
import { PartFormDialog } from './PartFormDialog'
import { PartTransferDialog } from './PartTransferDialog'

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()

const MOVEMENT_LABEL: Record<PartMovement['kind'], string> = {
  entrada: 'Entrada',
  transferencia: 'Transferência',
  'baixa-os': 'Baixa por OS',
  ajuste: 'Ajuste',
}

/** Página "Estoque & Peças": peças, saldos por local, transferências e histórico. */
export function InventoryPage() {
  const [parts, setParts] = useState<PartView[] | null>(null)
  const [locations, setLocations] = useState<StockLocation[]>([])
  const [movements, setMovements] = useState<PartMovement[]>([])
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historyPart, setHistoryPart] = useState<PartView | undefined>(undefined)
  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<PartView | undefined>(undefined)
  const [transferPart, setTransferPart] = useState<PartView | undefined>(undefined)
  const [query, setQuery] = useState('')
  const [onlyLow, setOnlyLow] = useState(false)
  const [loadError, setLoadError] = useState('')
  const { toast } = useToast()
  const { profile } = useProfile()
  const access = currentAccessContext()
  const myTechnicianId = access.profile === 'tecnico' ? access.technicianId : undefined

  const canWrite = profile === 'gestor' || profile === 'lider'
  const isTechnician = profile === 'tecnico'

  async function reload() {
    try {
      setLoadError('')
      const [list, locs, movs] = await Promise.all([
        inventoryService.listParts(),
        inventoryService.listLocations(),
        inventoryService.listMovements(),
      ])
      setParts(list)
      setLocations(locs)
      setMovements(movs)
    } catch (error) {
      setParts((prev) => prev ?? [])
      setLoadError(error instanceof Error ? error.message : 'Não foi possível carregar o estoque.')
    }
  }

  useEffect(() => {
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [profile, myTechnicianId])

  const filtered = useMemo(() => {
    const term = normalize(query.trim())
    return (parts ?? [])
      .filter((part) => (onlyLow ? part.low : true))
      .filter((part) => {
        if (!term) return true
        const haystack = normalize(
          [part.code, part.description, part.compatibleEquipment.join(' ')].join(' '),
        )
        return haystack.includes(term)
      })
      .sort((a, b) => {
        const byLow = Number(b.low) - Number(a.low)
        if (byLow !== 0) return byLow
        return a.code.localeCompare(b.code, 'pt-BR')
      })
  }, [parts, query, onlyLow])

  if (parts === null) {
    return (
      <div className="flex min-h-[40dvh] items-center justify-center text-muted-foreground">
        <Loader2 className="mr-2 size-5 animate-spin" aria-hidden="true" />
        Carregando estoque…
      </div>
    )
  }

  const lowCount = (parts ?? []).filter((part) => part.low).length

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">
            Estoque &amp; Peças
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {isTechnician
              ? 'Saldo das peças no seu veículo. Para pedir peças, fale com o Líder Técnico.'
              : 'Peças do almoxarifado Paulínia e do veículo de cada técnico, com transferências e baixa automática por OS.'}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" onClick={() => setHistoryOpen(true)}>
            <ClipboardList className="mr-2 size-4" aria-hidden="true" />
            Histórico de movimentações
          </Button>
          {canWrite && (
            <Button
              onClick={() => {
                setEditing(undefined)
                setFormOpen(true)
              }}
            >
              <Plus className="mr-2 size-4" aria-hidden="true" />
              Nova peça
            </Button>
          )}
        </div>
      </div>

      <Card>
        <CardContent className="grid gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 lg:items-end">
          <div className="grid gap-1.5 lg:col-span-2">
            <Label htmlFor="part-search">Buscar</Label>
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
                aria-hidden="true"
              />
              <Input
                id="part-search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder="Código, descrição ou equipamento compatível"
                className="pl-9"
              />
            </div>
          </div>
          {canWrite && (
            <div className="flex items-center gap-2">
              <Button
                type="button"
                variant={onlyLow ? 'default' : 'outline'}
                onClick={() => setOnlyLow((prev) => !prev)}
                aria-pressed={onlyLow}
              >
                <PackageSearch className="mr-2 size-4" aria-hidden="true" />
                Abaixo do ponto ({lowCount})
              </Button>
            </div>
          )}
        </CardContent>
      </Card>

      {loadError && (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-md bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
          role="alert"
        >
          <span>Erro ao carregar o estoque. Verifique a conexão e tente novamente.</span>
          <Button size="sm" variant="outline" onClick={() => void reload()}>
            Tentar novamente
          </Button>
        </div>
      )}

      {!loadError && filtered.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center gap-2 py-12 text-center">
            <p className="font-medium text-foreground">Nenhuma peça encontrada</p>
            <p className="max-w-md text-sm text-muted-foreground">
              {(parts ?? []).length === 0
                ? 'Cadastre a primeira peça do almoxarifado.'
                : 'Ajuste a busca ou o filtro de ponto de reposição.'}
            </p>
          </CardContent>
        </Card>
      ) : loadError ? null : (
        <Card>
          <CardContent className="p-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Código</TableHead>
                  <TableHead>Descrição</TableHead>
                  <TableHead>Equipamentos compatíveis</TableHead>
                  <TableHead className="text-right">Custo (R$)</TableHead>
                  <TableHead className="text-right">Ponto de reposição</TableHead>
                  <TableHead>Saldos por local</TableHead>
                  <TableHead className="text-right">Ações</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((part) => (
                  <TableRow key={part.id}>
                    <TableCell className="font-medium">
                      {part.code}
                      {part.low && (
                        <Badge variant="destructive" className="ml-2">
                          Abaixo do ponto
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell className="max-w-[16rem] truncate" title={part.description}>
                      {part.description}
                    </TableCell>
                    <TableCell className="max-w-[14rem]">
                      <div className="flex flex-wrap gap-1">
                        {part.compatibleEquipment.length === 0 ? (
                          <span className="text-sm text-muted-foreground">—</span>
                        ) : (
                          part.compatibleEquipment.map((item) => (
                            <Badge key={item} variant="secondary">
                              {item}
                            </Badge>
                          ))
                        )}
                      </div>
                    </TableCell>
                    <TableCell className="text-right">
                      {part.cost > 0 ? formatCurrency(part.cost) : '—'}
                    </TableCell>
                    <TableCell className="text-right">{part.reorderPoint}</TableCell>
                    <TableCell>
                      <div className="flex flex-wrap gap-1">
                        {locations.map((loc) => {
                          const qty = part.stock?.[loc.id] ?? 0
                          return (
                            <Badge
                              key={loc.id}
                              variant={qty <= 0 ? 'destructive' : 'outline'}
                              title={loc.label}
                            >
                              {loc.label}: {qty}
                            </Badge>
                          )
                        })}
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex justify-end gap-1">
                        {canWrite && (
                          <>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => {
                                setEditing(part)
                                setFormOpen(true)
                              }}
                              aria-label={`Editar peça ${part.code}`}
                            >
                              <Pencil className="size-4" aria-hidden="true" />
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setTransferPart(part)}
                              aria-label={`Transferir peça ${part.code}`}
                            >
                              <ArrowDownUp className="size-4" aria-hidden="true" />
                            </Button>
                          </>
                        )}
                        <Button
                          size="sm"
                          variant="ghost"
                          onClick={() => {
                            setHistoryPart(part)
                            setHistoryOpen(true)
                          }}
                          aria-label={`Histórico da peça ${part.code}`}
                        >
                          <ClipboardList className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}

      <p className="text-sm text-muted-foreground" aria-live="polite">
        {filtered.length} de {(parts ?? []).length} {(parts ?? []).length === 1 ? 'peça' : 'peças'}
        {(query.trim() || onlyLow) && ' (filtrado)'}
      </p>

      <PartFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        part={editing}
        onSaved={() => {
          void reload()
          toast({
            title: editing ? 'Peça atualizada' : 'Peça cadastrada',
            description: 'O estoque foi atualizado.',
          })
        }}
      />

      {transferPart && (
        <PartTransferDialog
          open
          onOpenChange={(open) => {
            if (!open) setTransferPart(undefined)
          }}
          part={transferPart}
          locations={locations}
          onTransferred={() => {
            void reload()
            toast({
              title: 'Transferência registrada',
              description: 'Os saldos dos locais foram atualizados.',
            })
          }}
        />
      )}

      <Dialog open={historyOpen} onOpenChange={setHistoryOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>
              {historyPart
                ? `Histórico — ${historyPart.code} (${historyPart.description})`
                : 'Histórico de movimentações'}
            </DialogTitle>
            <DialogDescription>
              Entradas, transferências e baixas por OS, do mais recente para o mais antigo.
            </DialogDescription>
          </DialogHeader>
          <ul className="grid gap-2">
            {movements
              .filter((movement) => !historyPart || movement.partId === historyPart.id)
              .slice(0, 80)
              .map((movement) => {
                const part = parts.find((item) => item.id === movement.partId)
                const from = movement.fromLocationId
                  ? locationById(movement.fromLocationId)
                  : undefined
                const to = movement.toLocationId ? locationById(movement.toLocationId) : undefined
                return (
                  <li key={movement.id} className="rounded-md border p-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-medium">
                        {part ? `${part.code} — ${part.description}` : 'Peça removida'}
                      </span>
                      <Badge variant="secondary">{MOVEMENT_LABEL[movement.kind]}</Badge>
                    </div>
                    <p className="mt-1 text-muted-foreground">
                      {movement.kind === 'entrada'
                        ? `Entrada de ${movement.quantity} unidade(s) em ${to?.label ?? movement.toLocationId}`
                        : movement.kind === 'transferencia'
                          ? `Transferência de ${movement.quantity} unidade(s): ${from?.label ?? movement.fromLocationId} → ${to?.label ?? movement.toLocationId}`
                          : `Baixa de ${movement.quantity} unidade(s) de ${from?.label ?? movement.fromLocationId}${movement.orderId ? ` (OS ${movement.orderId})` : ''}`}
                    </p>
                    <p className="mt-0.5 text-xs text-muted-foreground">
                      {formatDateTime(movement.date)} · {movement.author}
                      {movement.note ? ` · ${movement.note}` : ''}
                    </p>
                  </li>
                )
              })}
            {movements.filter((movement) => !historyPart || movement.partId === historyPart.id)
              .length === 0 && (
              <li className="py-6 text-center text-sm text-muted-foreground">
                Nenhuma movimentação registrada ainda.
              </li>
            )}
          </ul>
        </DialogContent>
      </Dialog>
    </div>
  )
}
