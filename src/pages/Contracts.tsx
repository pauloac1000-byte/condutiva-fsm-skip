import { useEffect, useState } from 'react'
import { FileCheck2, Search } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { FieldError } from '@/pages/ClientForms'
import { contractService } from '@/services/contractService'
import { clientService, type Client, type Plant } from '@/services/clientService'
import { MODALITY_OPTIONS } from '@/data/exampleData'
import { formatCurrency } from '@/components/dashboard/DashboardPrimitives'

type Modality = (typeof MODALITY_OPTIONS)[number]

interface ModalityCount {
  modality: Modality
  count: number
}

const BADGE_STYLES: Record<Modality, string> = {
  Garantia: 'bg-[#2E7D32]/10 text-[#2E7D32]',
  'Serviços Extras': 'bg-[#6B6B6B]/15 text-[#4F4F4F]',
  'Instalação Técnica': 'bg-[#5B7FDB]/10 text-[#3B5BC4]',
  'Atendimento Técnico': 'bg-[#5B7FDB]/15 text-[#3B5BC4]',
  'Visita Comercial': 'bg-[#E0A100]/15 text-[#8A6100]',
  'Homologação & Desenvolvimento': 'bg-[#7C4DFF]/10 text-[#5B2EC9]',
  'Atendimento Remoto': 'bg-[#00838F]/10 text-[#00646E]',
  'Contrato de Serviço': 'bg-[#B9D232]/15 text-[#4C5B0A]',
}

/** Widget discreto: OS por modalidade no mês corrente, no padrão dos widgets do Painel. */
export function ModalityMonthWidget() {
  const [counts, setCounts] = useState<ModalityCount[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void (async () => {
      try {
        const result = await contractService.modalityCountsThisMonth()
        if (active) setCounts(result)
      } catch {
        if (active) setError('Não foi possível carregar as modalidades.')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [])

  const total = counts.reduce((acc, entry) => acc + entry.count, 0)

  return (
    <section
      aria-labelledby="os-por-modalidade-title"
      className="rounded-xl border border-border bg-card p-5 shadow-sm"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 id="os-por-modalidade-title" className="text-base font-semibold text-foreground">
            OS por modalidade no mês
          </h2>
          <p className="text-xs text-muted-foreground">
            Distribuição das ordens abertas no mês corrente · {total} no total
          </p>
        </div>
        <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary-foreground">
          <FileCheck2 className="size-5" aria-hidden="true" />
        </span>
      </div>

      {loading ? (
        <p className="mt-4 text-sm text-muted-foreground">Carregando modalidades…</p>
      ) : error ? (
        <p role="alert" className="mt-4 text-sm text-destructive">
          {error}
        </p>
      ) : (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {counts.map((entry) => (
            <li
              key={entry.modality}
              className="flex items-center justify-between gap-3 rounded-lg border border-border/70 bg-background px-3 py-2"
            >
              <span
                className={`truncate rounded-full px-2 py-0.5 text-xs font-medium ${BADGE_STYLES[entry.modality]}`}
              >
                {entry.modality}
              </span>
              <span className="shrink-0 text-sm font-semibold tabular-nums text-foreground">
                {entry.count}
              </span>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

interface ContractRow {
  id: string
  clientName: string
  plants: string[]
  startsAt: string
  endsAt: string
  monthlyValue: number
  preventiveVisitsPerYear: number
  status: 'Vigente' | 'Vence em breve' | 'Encerrado'
}

function contractStatus(endsAt: string): ContractRow['status'] {
  const today = new Date()
  const end = new Date(`${endsAt}T23:59:59`)
  const daysLeft = Math.ceil((end.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
  if (daysLeft < 0) return 'Encerrado'
  if (daysLeft <= 30) return 'Vence em breve'
  return 'Vigente'
}

const STATUS_STYLES: Record<ContractRow['status'], string> = {
  Vigente: 'bg-[#2E7D32]/10 text-[#2E7D32]',
  'Vence em breve': 'bg-[#E0A100]/15 text-[#8A6100]',
  Encerrado: 'bg-[#6B6B6B]/15 text-[#4F4F4F]',
}

function formatDateBR(dateIso: string): string {
  const [y, m, d] = dateIso.split('-')
  return `${d}/${m}/${y}`
}

interface ContractsPageProps {
  dataVersion: number
}

export default function ContractsPage({ dataVersion }: ContractsPageProps) {
  const [contracts, setContracts] = useState<ContractRow[]>([])
  const [clients, setClients] = useState<Client[]>([])
  const [plants, setPlants] = useState<Plant[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'todos' | ContractRow['status']>('todos')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [formError, setFormError] = useState<string | null>(null)

  useEffect(() => {
    let active = true
    void (async () => {
      setLoading(true)
      try {
        const [raw, clientList, plantList] = await Promise.all([
          contractService.list(),
          clientService.listAsync(),
          clientService.listPlants(),
        ])
        if (!active) return
        const clientById = new Map(clientList.map((c) => [c.id, c]))
        const plantById = new Map(plantList.map((p) => [p.id, p]))
        setContracts(
          raw.map((contract) => ({
            id: contract.id,
            clientName: clientById.get(contract.clientId)?.name ?? contract.clientId,
            plants: contract.plantIds.map((id) => plantById.get(id)?.name ?? id),
            startsAt: contract.startsAt,
            endsAt: contract.endsAt,
            monthlyValue: contract.monthlyValue,
            preventiveVisitsPerYear: contract.preventiveVisitsPerYear,
            status: contractStatus(contract.endsAt),
          })),
        )
        setClients(clientList)
        setPlants(plantList)
        setError(null)
      } catch {
        if (active) setError('Não foi possível carregar os contratos.')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [dataVersion])

  const filtered = contracts.filter((contract) => {
    const matchesSearch =
      search.trim() === '' ||
      contract.clientName.toLowerCase().includes(search.trim().toLowerCase()) ||
      contract.id.toLowerCase().includes(search.trim().toLowerCase())
    const matchesStatus = statusFilter === 'todos' || contract.status === statusFilter
    return matchesSearch && matchesStatus
  })

  function handleEdit(id: string) {
    setEditingId(id)
    setFormError(null)
    setDialogOpen(true)
  }

  function handleNew() {
    setEditingId(null)
    setFormError(null)
    setDialogOpen(true)
  }

  const editingContract = contracts.find((contract) => contract.id === editingId)

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Contratos de Serviço
          </p>
          <h1 className="mt-1 text-2xl font-bold text-foreground">
            Contratos de serviço com clientes
          </h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Vigência, valor mensal, visitas preventivas e SLA por prioridade de cada contrato.
          </p>
        </div>
        <Button type="button" onClick={handleNew}>
          Novo contrato
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[14rem] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            aria-label="Buscar contrato por cliente ou código"
            placeholder="Buscar por cliente ou código…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-9"
          />
        </div>
        <Select
          value={statusFilter}
          onValueChange={(value) => setStatusFilter(value as typeof statusFilter)}
        >
          <SelectTrigger className="w-44" aria-label="Filtrar por status da vigência">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os status</SelectItem>
            <SelectItem value="Vigente">Vigente</SelectItem>
            <SelectItem value="Vence em breve">Vence em breve</SelectItem>
            <SelectItem value="Encerrado">Encerrado</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {loading ? (
        <p className="text-sm text-muted-foreground">Carregando contratos…</p>
      ) : error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
          Nenhum contrato encontrado com os filtros atuais.
        </p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-border bg-card shadow-sm">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Cliente</TableHead>
                <TableHead>Plantas cobertas</TableHead>
                <TableHead>Vigência</TableHead>
                <TableHead className="text-right">Valor mensal</TableHead>
                <TableHead className="text-right">Visitas/ano</TableHead>
                <TableHead>Status</TableHead>
                <TableHead className="text-right">Ações</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {filtered.map((contract) => (
                <TableRow key={contract.id}>
                  <TableCell className="font-medium">{contract.clientName}</TableCell>
                  <TableCell className="max-w-[16rem] truncate text-muted-foreground">
                    {contract.plants.join(', ') || '—'}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-muted-foreground">
                    {formatDateBR(contract.startsAt)} → {formatDateBR(contract.endsAt)}
                  </TableCell>
                  <TableCell className="whitespace-nowrap text-right tabular-nums">
                    {formatCurrency(contract.monthlyValue)}
                  </TableCell>
                  <TableCell className="text-right tabular-nums">
                    {contract.preventiveVisitsPerYear}
                  </TableCell>
                  <TableCell>
                    <span
                      className={`inline-block rounded-full px-2.5 py-0.5 text-xs font-medium ${STATUS_STYLES[contract.status]}`}
                    >
                      {contract.status}
                    </span>
                  </TableCell>
                  <TableCell className="text-right">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => handleEdit(contract.id)}
                    >
                      Editar
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </div>
      )}

      <ContractFormDialog
        open={dialogOpen}
        onOpenChange={(next) => {
          setDialogOpen(next)
          if (!next) setEditingId(null)
        }}
        contract={editingContract}
        clients={clients}
        plants={plants}
        onSaved={() => setFormError(null)}
        formError={formError}
        setFormError={setFormError}
      />
      {dialogOpen && editingId && !editingContract && (
        <p role="alert" className="text-sm text-destructive">
          Contrato não encontrado para edição.
        </p>
      )}
    </div>
  )
}

import { useEffect as useEffect2 } from 'react'
void useEffect2
