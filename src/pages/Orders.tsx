import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import {
  AlertTriangle,
  ClipboardPaste,
  Download,
  Eye,
  FilePlus2,
  Loader2,
  Search,
  WifiOff,
} from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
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
import { SlaBadge, StatusBadge, formatDate } from '@/components/dashboard/DashboardPrimitives'
import { ImportOrderDialog } from '@/pages/ImportOrderDialog'
import { OrderDetailDialog } from '@/pages/OrderDetailDialog'
import { MODALITY_OPTIONS, PRIORITY_OPTIONS, priorityLabel } from '@/data/exampleData'
import type { OrderStatus, Priority, ServiceModality } from '@/data/exampleData'
import { ORDER_STATUS_OPTIONS } from '@/services/orderLifecycle'
import type { TeamMemberView } from '@/services/teamService'
import { orderService, type ServiceOrder } from '@/services/orderService'
import { clientService, type Client } from '@/services/clientService'
import { teamService } from '@/services/teamService'
import { offlineService, OFFLINE_DOWNLOAD_PROFILES } from '@/services/offlineService'
import { offlineConflicts } from '@/services/offlineConflictStore'
import { currentProfile } from '@/services/accessControl'
import type { ImportedOrderDraft } from '@/services/orderImportService'
import { cn } from '@/lib/utils'

const MODALITY_STYLES: Record<ServiceModality, string> = {
  Garantia: 'bg-[#2E7D32]/10 text-[#2E7D32]',
  'Serviços Extras': 'bg-[#6B6B6B]/15 text-[#4F4F4F]',
  'Instalação Técnica': 'bg-[#5B7FDB]/10 text-[#3B5BC4]',
  'Atendimento Técnico': 'bg-[#5B7FDB]/15 text-[#3B5BC4]',
  'Visita Comercial': 'bg-[#E0A100]/15 text-[#8A6100]',
  'Homologação & Desenvolvimento': 'bg-[#7C4DFF]/10 text-[#5B2EC9]',
  'Atendimento Remoto': 'bg-[#00838F]/10 text-[#00646E]',
  'Contrato de Serviço': 'bg-[#B9D232]/15 text-[#4C5B0A]',
}

const PRIORITY_STYLES: Record<Priority, string> = {
  Baixa: 'bg-[#6B6B6B]/10 text-[#4F4F4F]',
  Média: 'bg-[#111311]/[0.06] text-[#111311]',
  Alta: 'bg-[#E0A100]/15 text-[#7A5800]',
  Crítica: 'bg-[#C62828]/10 text-[#B32222]',
}

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
}

function isOverdue(order: ServiceOrder): boolean {
  if (order.status === 'Concluída' || order.status === 'Cancelada') return false
  return order.deadline < new Date().toISOString().slice(0, 10)
}

export default function OrdersPage() {
  const navigate = useNavigate()
  const [searchParams, setSearchParams] = useSearchParams()
  const { toast } = useToast()
  const [orders, setOrders] = useState<ServiceOrder[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState<'todos' | OrderStatus>('todos')
  const [modalityFilter, setModalityFilter] = useState<'todas' | ServiceModality>('todas')
  const [priorityFilter, setPriorityFilter] = useState<'todas' | Priority>('todas')
  const [clientFilter, setClientFilter] = useState<'todos' | string>('todos')
  const [technicianFilter, setTechnicianFilter] = useState<'todos' | string>('todos')
  const [clients, setClients] = useState<Client[]>([])
  const [technicians, setTechnicians] = useState<TeamMemberView[]>([])
  const [importOpen, setImportOpen] = useState(false)
  const [detailOrderId, setDetailOrderId] = useState<string | null>(null)
  const [reloadKey, setReloadKey] = useState(0)
  const [downloadedIds, setDownloadedIds] = useState<Set<string>>(new Set())
  const [conflictOrderIds, setConflictOrderIds] = useState<Set<string>>(new Set())
  const [downloading, setDownloading] = useState(false)
  const canDownload = OFFLINE_DOWNLOAD_PROFILES.includes(
    currentProfile() as (typeof OFFLINE_DOWNLOAD_PROFILES)[number],
  )

  useEffect(() => {
    document.title = 'Ordens de serviço | Condutiva FSM'
  }, [])

  useEffect(() => {
    let active = true
    void (async () => {
      setLoading(true)
      try {
        const [result, clientList] = await Promise.all([
          orderService.list(),
          Promise.resolve(clientService.list()).catch(() => [] as Client[]),
        ])
        if (active) {
          setOrders(result)
          setClients(clientList)
          setError(null)
        }
        try {
          const teamList = await teamService.list()
          if (active) setTechnicians(teamList)
        } catch {
          // Perfis sem acesso à equipe completa: filtro fica só com quem aparece nas OS.
          if (active) setTechnicians([])
        }
      } catch {
        if (active) setError('Não foi possível carregar as ordens de serviço.')
      } finally {
        if (active) setLoading(false)
      }
    })()
    return () => {
      active = false
    }
  }, [reloadKey])

  // Quais ordens estão disponíveis offline (badge "Offline" na linha).
  const refreshDownloaded = useCallback(async () => {
    try {
      const entries = await offlineService.listDownloaded()
      setDownloadedIds(new Set(entries.map((entry) => entry.orderId)))
    } catch {
      setDownloadedIds(new Set())
    }
  }, [])

  useEffect(() => {
    if (!canDownload) return
    void refreshDownloaded()
  }, [canDownload, refreshDownloaded, reloadKey])

  // OS marcadas "Conflito a revisar": as duas versões (servidor + técnico)
  // estão guardadas no aparelho e a OS aguarda revisão do Líder Técnico.
  useEffect(() => {
    let active = true
    void offlineConflicts
      .countByOrder()
      .then((counts) => {
        if (active) setConflictOrderIds(new Set(counts.keys()))
      })
      .catch(() => {
        if (active) setConflictOrderIds(new Set())
      })
    return () => {
      active = false
    }
  }, [reloadKey])

  // Deep-link do Painel do Líder: /os?order=OS-... abre o diálogo de detalhes.
  useEffect(() => {
    const target = searchParams.get('order')
    if (target && !loading) {
      setDetailOrderId(target)
      setSearchParams({}, { replace: true })
    }
  }, [searchParams, loading, setSearchParams])

  async function handleDownloadWeek() {
    setDownloading(true)
    try {
      const count = await offlineService.downloadWeekOrders()
      await refreshDownloaded()
      toast({
        title:
          count === 0
            ? 'Nenhuma OS da semana para baixar'
            : `${count} OS baixada${count === 1 ? '' : 's'} para o aparelho`,
        description:
          count === 0
            ? 'Não há ordens agendadas para os próximos 7 dias ou em execução.'
            : 'Agora você pode executá-las sem internet, na tela de detalhes.',
      })
    } catch (downloadError) {
      toast({
        title: 'Falha ao baixar OS da semana',
        description:
          downloadError instanceof Error
            ? downloadError.message
            : 'Tente novamente quando houver conexão.',
        variant: 'destructive',
      })
    } finally {
      setDownloading(false)
    }
  }

  const filtered = useMemo(() => {
    const term = normalize(search)
    return orders.filter((order) => {
      if (statusFilter !== 'todos' && order.status !== statusFilter) return false
      if (modalityFilter !== 'todas' && order.modality !== modalityFilter) return false
      if (priorityFilter !== 'todas' && order.priority !== priorityFilter) return false
      if (clientFilter !== 'todos' && order.clientId !== clientFilter) return false
      if (
        technicianFilter !== 'todos' &&
        (order.technicianId ?? 'sem-tecnico') !== technicianFilter
      )
        return false
      if (!term) return true
      const haystack = [order.id, order.clientName, order.plantName, order.location]
        .filter(Boolean)
        .join(' ')
      return normalize(haystack).includes(term)
    })
  }, [orders, search, statusFilter, modalityFilter, priorityFilter, clientFilter, technicianFilter])

  /** Opções do filtro de técnico: equipe visível + quem já aparece nas OS do perfil. */
  const technicianOptions = useMemo(() => {
    const byId = new Map<string, { id: string; name: string }>()
    for (const tech of technicians) byId.set(tech.id, { id: tech.id, name: tech.name })
    for (const order of orders) {
      if (order.technicianId && !byId.has(order.technicianId)) {
        byId.set(order.technicianId, { id: order.technicianId, name: order.technicianId })
      }
    }
    return [...byId.values()]
  }, [technicians, orders])

  function handleImportApproved(draft: ImportedOrderDraft) {
    navigate('/ordens/nova', { state: { draft } })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Ordens de Serviço
          </p>
          <h1 className="mt-1 text-2xl font-bold text-foreground md:text-3xl">Ordens de serviço</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Acompanhe aberturas, prazos por modalidade e status de cada atendimento.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {canDownload && (
            <Button
              type="button"
              variant="outline"
              disabled={downloading || loading}
              onClick={() => void handleDownloadWeek()}
            >
              {downloading ? (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              ) : (
                <Download className="size-4" aria-hidden="true" />
              )}
              Baixar OS da semana
            </Button>
          )}
          <Button type="button" variant="outline" onClick={() => setImportOpen(true)}>
            <ClipboardPaste className="size-4" aria-hidden="true" />
            Importar OS
          </Button>
          <Button asChild type="button">
            <Link to="/ordens/nova">
              <FilePlus2 className="size-4" aria-hidden="true" />
              Nova OS
            </Link>
          </Button>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-[14rem] flex-1">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            aria-label="Buscar ordem por número, cliente ou planta"
            placeholder="Buscar por número, cliente ou planta…"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="pl-9"
          />
        </div>
        <Select
          value={statusFilter}
          onValueChange={(value) => setStatusFilter(value as typeof statusFilter)}
        >
          <SelectTrigger className="w-44" aria-label="Filtrar por status">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os status</SelectItem>
            {ORDER_STATUS_OPTIONS.map((status) => (
              <SelectItem key={status} value={status}>
                {status}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={clientFilter}
          onValueChange={(value) => setClientFilter(value as typeof clientFilter)}
        >
          <SelectTrigger className="w-52" aria-label="Filtrar por cliente">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os clientes</SelectItem>
            {clients.map((client) => (
              <SelectItem key={client.id} value={client.id}>
                {client.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={technicianFilter}
          onValueChange={(value) => setTechnicianFilter(value as typeof technicianFilter)}
        >
          <SelectTrigger className="w-48" aria-label="Filtrar por técnico">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todos">Todos os técnicos</SelectItem>
            <SelectItem value="sem-tecnico">Sem técnico atribuído</SelectItem>
            {technicianOptions.map((tech) => (
              <SelectItem key={tech.id} value={tech.id}>
                {tech.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={modalityFilter}
          onValueChange={(value) => setModalityFilter(value as typeof modalityFilter)}
        >
          <SelectTrigger className="w-52" aria-label="Filtrar por modalidade">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas as modalidades</SelectItem>
            {MODALITY_OPTIONS.map((modality) => (
              <SelectItem key={modality} value={modality}>
                {modality}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select
          value={priorityFilter}
          onValueChange={(value) => setPriorityFilter(value as typeof priorityFilter)}
        >
          <SelectTrigger className="w-48" aria-label="Filtrar por prioridade">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="todas">Todas as prioridades</SelectItem>
            {PRIORITY_OPTIONS.map((option) => (
              <SelectItem key={option.value} value={option.value}>
                {option.label}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      {loading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Carregando ordens de serviço…
        </p>
      ) : error ? (
        <div
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm font-medium text-destructive"
          role="alert"
        >
          <span>Erro ao carregar as ordens de serviço. Verifique a conexão e tente novamente.</span>
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => setReloadKey((key) => key + 1)}
          >
            Tentar novamente
          </Button>
        </div>
      ) : filtered.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border bg-card p-8 text-center text-sm text-muted-foreground">
          {orders.length === 0
            ? 'Nenhuma ordem de serviço disponível para o seu perfil.'
            : 'Nenhuma ordem encontrada com os filtros atuais.'}
        </p>
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground" aria-live="polite">
            {filtered.length} de {orders.length} ordens
          </p>
          <div className="overflow-x-auto rounded-xl border border-border bg-card shadow-sm">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Número</TableHead>
                  <TableHead>Cliente / Planta</TableHead>
                  <TableHead>Tipo</TableHead>
                  <TableHead>Modalidade</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Prioridade</TableHead>
                  <TableHead>SLA</TableHead>
                  <TableHead>Abertura</TableHead>
                  <TableHead>Prazo</TableHead>
                  <TableHead className="text-right">
                    <span className="sr-only">Ações</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filtered.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="whitespace-nowrap font-mono text-sm font-semibold text-foreground">
                      {order.id}
                      {conflictOrderIds.has(order.id) && (
                        <Badge
                          variant="outline"
                          className="ml-2 gap-1 border-[#E0A100]/40 bg-[#E0A100]/10 font-sans text-xs text-[#8A6100]"
                        >
                          <AlertTriangle className="size-3" aria-hidden="true" />
                          Conflito a revisar
                        </Badge>
                      )}
                      {downloadedIds.has(order.id) && (
                        <Badge
                          variant="outline"
                          className="ml-2 gap-1 font-sans text-xs text-[#4D7C0F]"
                        >
                          <WifiOff className="size-3" aria-hidden="true" />
                          Offline
                        </Badge>
                      )}
                    </TableCell>
                    <TableCell>
                      <span className="block font-medium text-foreground">
                        {order.clientName || 'Cliente não informado'}
                      </span>
                      {order.plantName && (
                        <span className="block text-xs text-muted-foreground">
                          {order.plantName}
                        </span>
                      )}
                    </TableCell>
                    <TableCell className="max-w-[12rem] truncate text-muted-foreground">
                      {order.type}
                    </TableCell>
                    <TableCell>
                      {order.modality ? (
                        <span
                          className={cn(
                            'inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-medium',
                            MODALITY_STYLES[order.modality],
                          )}
                        >
                          {order.modality}
                        </span>
                      ) : (
                        <span className="text-xs text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell>
                      <StatusBadge status={order.status} />
                    </TableCell>
                    <TableCell>
                      <span
                        className={cn(
                          'inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold',
                          PRIORITY_STYLES[order.priority],
                        )}
                      >
                        {priorityLabel(order.priority)}
                      </span>
                    </TableCell>
                    <TableCell>
                      <SlaBadge
                        deadline={order.deadline}
                        openedAt={order.openedAt}
                        status={order.status}
                      />
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-muted-foreground">
                      {formatDate(order.openedAt)}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'whitespace-nowrap',
                        isOverdue(order) ? 'font-semibold text-[#B32222]' : 'text-muted-foreground',
                      )}
                    >
                      {formatDate(order.deadline)}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setDetailOrderId(order.id)}
                      >
                        <Eye className="mr-1.5 size-4" aria-hidden="true" />
                        Detalhes
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </div>
      )}

      <ImportOrderDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onApprove={handleImportApproved}
      />
      <OrderDetailDialog
        orderId={detailOrderId}
        open={detailOrderId !== null}
        onOpenChange={(open) => {
          if (!open) setDetailOrderId(null)
        }}
        onOrderChanged={() => setReloadKey((key) => key + 1)}
      />
    </div>
  )
}
