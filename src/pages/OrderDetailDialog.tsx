import { useCallback, useEffect, useState } from 'react'
import {
  AlertTriangle,
  Briefcase,
  Check,
  ClipboardList,
  FileCheck2,
  Loader2,
  FileText,
  ReceiptText,
  Send,
  WifiOff,
  X,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Textarea } from '@/components/ui/textarea'
import {
  StatusBadge,
  formatCurrency,
  formatDate,
  formatDateTime,
} from '@/components/dashboard/DashboardPrimitives'
import { useProfile } from '@/contexts/ProfileContext'
import { useToast } from '@/hooks/use-toast'
import { PermissionDeniedError } from '@/services/accessControl'
import { ValidationError } from '@/services/clientService'
import { OfflineExecutionPanel } from '@/pages/OrderOfflineExecution'
import { DeliverablesBoard } from '@/pages/OrderDeliverablesBoard'
import { ExecutionLogForm } from '@/pages/OrderExecutionLogForm'
import { AcceptanceSection } from '@/pages/OrderAcceptanceSection'
import { ServiceReportSection } from '@/pages/OrderServiceReportSection'
import { CalibrationReportsSection } from '@/pages/OrderCalibrationReportsSection'
import { orderNeedsCalibration } from '@/services/orderDeliverables'
import {
  deliverableItemsFor,
  executionReviewReadiness,
  orderDeliverablesService,
  type UsedPartItem,
} from '@/services/orderDeliverables'
import { orderAcceptanceService } from '@/services/orderAcceptance'
import { reviewService } from '@/services/reviewService'
import { ReviewPanel } from '@/pages/OrderReviewPanel'
import { TechnicianSuggestionSection } from '@/pages/OrderTechnicianSuggestionSection'
import { serviceCatalogService } from '@/services/serviceCatalogService'
import { currentAccessContext } from '@/services/accessControl'
import { triageService } from '@/services/triageService'
import { TriagePanel } from '@/pages/OrderTriagePanel'
import { AiDiagnosisSection } from '@/pages/OrderAiDiagnosisSection'
import { setAssistantOrderContext } from '@/services/assistantService'
import type { TriageContextData, TriageResultRecord } from '@/services/triageService'
import type { TriageOutcome } from '@/data/exampleData'
import {
  orderService,
  type AdditionalItem,
  type OrderProposalInfo,
  type ServiceOrder,
} from '@/services/orderService'

const ADDITIONAL_STATUS_STYLES: Record<AdditionalItem['status'], string> = {
  'Pendente de Aprovação': 'bg-[#E0A100]/15 text-[#7A5800]',
  Aprovado: 'bg-[#2E7D32]/10 text-[#2E7D32]',
  Recusado: 'bg-[#C62828]/10 text-[#B32222]',
}

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="text-sm text-foreground">{children}</dd>
    </div>
  )
}

function AdditionalItemRow({
  item,
  canDecide,
  busy,
  onDecide,
}: {
  item: AdditionalItem
  canDecide: boolean
  busy: boolean
  onDecide: (itemId: string, decision: 'Aprovado' | 'Recusado') => void
}) {
  return (
    <li className="rounded-xl border border-border bg-muted/25 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{item.description}</p>
          <p className="mt-1 text-xs text-muted-foreground">
            Solicitado por {item.requestedBy} · {formatDateTime(item.requestedAt)}
            {item.hours !== undefined && ` · ${item.hours} h previstas`}
          </p>
          {item.decisionNote && (
            <p className="mt-1 text-xs italic text-muted-foreground">
              {item.decidedBy && `${item.decidedBy}: `}
              {item.decisionNote}
            </p>
          )}
        </div>
        <div className="flex shrink-0 items-center gap-2">
          {item.value !== undefined && (
            <span className="whitespace-nowrap text-sm font-semibold text-foreground">
              {formatCurrency(item.value)}
            </span>
          )}
          <span
            className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${ADDITIONAL_STATUS_STYLES[item.status]}`}
          >
            {item.status}
          </span>
        </div>
      </div>
      {canDecide && item.status === 'Pendente de Aprovação' && (
        <div className="mt-3 flex gap-2">
          <Button
            type="button"
            size="sm"
            disabled={busy}
            onClick={() => onDecide(item.id, 'Aprovado')}
          >
            <Check className="mr-1 size-4" aria-hidden="true" />
            Aprovar
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => onDecide(item.id, 'Recusado')}
          >
            <X className="mr-1 size-4" aria-hidden="true" />
            Recusar
          </Button>
        </div>
      )}
    </li>
  )
}

export function OrderDetailDialog({
  orderId,
  open,
  onOpenChange,
  onOrderChanged,
}: {
  orderId: string | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onOrderChanged: () => void
}) {
  const { profile } = useProfile()
  const { toast } = useToast()
  const [order, setOrder] = useState<ServiceOrder | null>(null)
  const [proposal, setProposal] = useState<OrderProposalInfo | null>(null)
  const [loading, setLoading] = useState(false)
  const [busyItem, setBusyItem] = useState(false)
  const [itemDescription, setItemDescription] = useState('')
  const [itemHours, setItemHours] = useState('')
  const [triage, setTriage] = useState<TriageContextData | null>(null)
  const [triageLoading, setTriageLoading] = useState(false)
  const [triageBusy, setTriageBusy] = useState(false)
  const [triageAnswers, setTriageAnswers] = useState<Record<string, string>>({})
  const [triageNote, setTriageNote] = useState('')
  const [busyDeliverableId, setBusyDeliverableId] = useState<string | null>(null)
  const [execLogBusy, setExecLogBusy] = useState(false)
  const [submitBusy, setSubmitBusy] = useState(false)
  const [acceptanceBusy, setAcceptanceBusy] = useState(false)
  const [typicalParts, setTypicalParts] = useState<string[]>([])

  const canDecideItems = profile === 'comercial' || profile === 'gestor'
  // A execução offline é para quem executa a OS em campo (a camada de
  // serviços valida a atribuição na hora do envio: mesma regra do online).
  const canExecuteOffline =
    profile === 'tecnico' || profile === 'parceiro' || profile === 'lider' || profile === 'gestor'
  // A triagem é operada por Gestor e Líder Técnico; o Comercial acompanha
  // somente leitura; técnico e parceiro nem veem o painel.
  const canOperateTriage = profile === 'gestor' || profile === 'lider'
  const seesTriage = canOperateTriage || profile === 'comercial'
  // Entregáveis: quem executa anexa (mesma alçada da execução offline);
  // validar/devolver é alçada de Gestor e Líder Técnico.
  const canAttachDeliverables = canExecuteOffline
  const canReviewDeliverables = profile === 'gestor' || profile === 'lider'
  // Painel de conferência: visível para Gestor/Líder quando a OS está na fila
  // (Concluída com validação pendente — o selo "Validada" vem depois).
  const showReviewPanel =
    canReviewDeliverables && order?.status === 'Concluída' && order?.validationPending === true

  const reloadTriage = useCallback(async () => {
    if (!orderId) return
    setTriageLoading(true)
    try {
      setTriage(await triageService.getContext(orderId))
    } catch {
      setTriage(null)
    } finally {
      setTriageLoading(false)
    }
  }, [orderId])

  async function handleRecordTriage(outcome: TriageOutcome) {
    if (!orderId) return
    setTriageBusy(true)
    try {
      const answers = Object.entries(triageAnswers)
        .filter(([, answer]) => answer.trim() !== '')
        .map(([questionId, answer]) => {
          const question = triage?.script.find((item) => item.id === questionId)
          return {
            question: question?.question ?? questionId,
            answer,
          }
        })
      const result: TriageResultRecord = await triageService.recordResult(orderId, {
        outcome,
        answers,
        note: triageNote.trim() || undefined,
      })
      toast({ title: `Triagem registrada: ${result.outcome}.` })
      await reload()
      await reloadTriage()
      onOrderChanged()
    } catch (error) {
      toast({
        title:
          error instanceof PermissionDeniedError
            ? error.message
            : error instanceof ValidationError
              ? error.message
              : 'Não foi possível registrar o resultado da triagem.',
        variant: 'destructive',
      })
    } finally {
      setTriageBusy(false)
    }
  }

  const reload = useCallback(async () => {
    if (!orderId) return
    setLoading(true)
    try {
      const [loadedOrder, loadedProposal] = await Promise.all([
        orderService.getById(orderId),
        orderService.getProposalInfo(orderId),
      ])
      setOrder(loadedOrder)
      setProposal(loadedProposal)
    } catch {
      setOrder(null)
      setProposal(null)
    } finally {
      setLoading(false)
    }
  }, [orderId])

  useEffect(() => {
    if (open && orderId) {
      void reload()
      if (profile === 'gestor' || profile === 'lider' || profile === 'comercial') {
        void reloadTriage()
      }
    }
    if (!open) {
      setOrder(null)
      setProposal(null)
      setItemDescription('')
      setItemHours('')
      setTriage(null)
      setTriageAnswers({})
      setTriageNote('')
      // O Assistente sai do contexto desta OS quando o diálogo fecha.
      setAssistantOrderContext(null)
    }
  }, [open, orderId, reload, reloadTriage, profile])

  // Contexto para o Assistente IA: publica o id público da OS enquanto o
  // diálogo está aberto (servidor completa cliente/ativo/sintoma/histórico).
  useEffect(() => {
    setAssistantOrderContext(open && orderId ? orderId : null)
    return () => setAssistantOrderContext(null)
  }, [open, orderId])

  // Peças típicas do tipo de serviço (catálogo) para sugerir no registro.
  useEffect(() => {
    if (!order) {
      setTypicalParts([])
      return
    }
    let active = true
    void serviceCatalogService
      .list()
      .then((items) => {
        if (active)
          setTypicalParts(items.find((item) => item.name === order.type)?.typicalParts ?? [])
      })
      .catch(() => {})
    return () => {
      active = false
    }
  }, [order])

  function actionErrorMessage(error: unknown, fallback: string): string {
    if (error instanceof PermissionDeniedError || error instanceof ValidationError) {
      return error.message
    }
    return fallback
  }

  async function handleAttachDeliverable(itemId: string, fileName: string) {
    if (!orderId) return
    setBusyDeliverableId(itemId)
    try {
      await orderDeliverablesService.attachItem(orderId, itemId, fileName)
      toast({ title: 'Entregável anexado.' })
      await reload()
      onOrderChanged()
    } catch (error) {
      toast({
        title: actionErrorMessage(error, 'Não foi possível anexar o entregável.'),
        variant: 'destructive',
      })
    } finally {
      setBusyDeliverableId(null)
    }
  }

  async function handleValidateDeliverable(itemId: string) {
    if (!orderId) return
    setBusyDeliverableId(itemId)
    try {
      await orderDeliverablesService.validateItem(orderId, itemId)
      toast({ title: 'Entregável validado.' })
      await reload()
      onOrderChanged()
    } catch (error) {
      toast({
        title: actionErrorMessage(error, 'Não foi possível validar o entregável.'),
        variant: 'destructive',
      })
    } finally {
      setBusyDeliverableId(null)
    }
  }

  async function handleReturnDeliverable(itemId: string, reason: string) {
    if (!orderId) return
    setBusyDeliverableId(itemId)
    try {
      await orderDeliverablesService.returnItem(orderId, itemId, reason)
      toast({ title: 'Entregável devolvido para correção.' })
      await reload()
      onOrderChanged()
    } catch (error) {
      toast({
        title: actionErrorMessage(error, 'Não foi possível devolver o entregável.'),
        variant: 'destructive',
      })
    } finally {
      setBusyDeliverableId(null)
    }
  }

  async function handleSaveExecutionLog(parts: UsedPartItem[], hours: number | undefined) {
    if (!orderId) return
    setExecLogBusy(true)
    try {
      await orderDeliverablesService.saveExecutionLog(orderId, {
        partsUsed: parts,
        workHours: hours,
      })
      toast({ title: 'Peças e horas registradas na OS.' })
      await reload()
      onOrderChanged()
    } catch (error) {
      toast({
        title: actionErrorMessage(error, 'Não foi possível salvar o registro de execução.'),
        variant: 'destructive',
      })
    } finally {
      setExecLogBusy(false)
    }
  }

  async function handleSubmitForReview() {
    if (!orderId) return
    setSubmitBusy(true)
    try {
      await orderDeliverablesService.submitForReview(orderId)
      toast({ title: 'OS enviada para conferência do Gestor/Líder.' })
      await reload()
      onOrderChanged()
    } catch (error) {
      toast({
        title: actionErrorMessage(error, 'Não foi possível enviar para conferência.'),
        variant: 'destructive',
      })
    } finally {
      setSubmitBusy(false)
    }
  }

  /** Incompleta: a OS fica em "Em execução" até completar os entregáveis. */
  async function handleMarkAwaitingDeliverables() {
    if (!orderId || !order || order.status === 'Em execução') return
    setSubmitBusy(true)
    try {
      await orderService.updateStatus(orderId, 'Em execução', currentAccessContext().userName)
      toast({ title: 'OS marcada como "Em execução": faltam entregáveis.' })
      await reload()
      onOrderChanged()
    } catch (error) {
      toast({
        title: actionErrorMessage(error, 'Não foi possível atualizar o status da OS.'),
        variant: 'destructive',
      })
    } finally {
      setSubmitBusy(false)
    }
  }

  /** Validar um entregável na conferência (delega ao reviewService). */
  async function handleReviewValidate(itemId: string) {
    if (!orderId) return
    setBusyDeliverableId(itemId)
    try {
      await reviewService.validateDeliverable(orderId, itemId)
      toast({ title: 'Entregável validado.' })
      await reload()
      onOrderChanged()
    } catch (error) {
      toast({
        title: actionErrorMessage(error, 'Não foi possível validar o entregável.'),
        variant: 'destructive',
      })
    } finally {
      setBusyDeliverableId(null)
    }
  }

  /** Devolver um entregável na conferência (motivo obrigatório, no serviço). */
  async function handleReviewReturn(itemId: string, reason: string) {
    if (!orderId) return
    setBusyDeliverableId(itemId)
    try {
      await reviewService.returnDeliverable(orderId, itemId, reason)
      toast({ title: 'Entregável devolvido para correção.' })
      await reload()
      onOrderChanged()
    } catch (error) {
      toast({
        title: actionErrorMessage(error, 'Não foi possível devolver o entregável.'),
        variant: 'destructive',
      })
    } finally {
      setBusyDeliverableId(null)
    }
  }

  /** Compartilhar a conferência e pedir o aval do Gestor (opcional). */
  async function handleRequestManagerReview() {
    if (!orderId) return
    setSubmitBusy(true)
    try {
      await reviewService.requestManagerAssessment(orderId)
      toast({ title: 'Conferência compartilhada com o Gestor; aval solicitado.' })
      await reload()
      onOrderChanged()
    } catch (error) {
      toast({
        title: actionErrorMessage(error, 'Não foi possível pedir o aval do Gestor.'),
        variant: 'destructive',
      })
    } finally {
      setSubmitBusy(false)
    }
  }

  /** Aval ou ressalva do Gestor sobre a conferência (opcional). */
  async function handleGiveManagerReview(decision: 'aval' | 'ressalva', comment?: string) {
    if (!orderId) return
    setSubmitBusy(true)
    try {
      await reviewService.giveAssessment(orderId, decision, comment)
      toast({
        title:
          decision === 'aval' ? 'Aval do Gestor registrado.' : 'Ressalva do Gestor registrada.',
      })
      await reload()
      onOrderChanged()
    } catch (error) {
      toast({
        title: actionErrorMessage(error, 'Não foi possível registrar o aval do Gestor.'),
        variant: 'destructive',
      })
    } finally {
      setSubmitBusy(false)
    }
  }

  async function handleReviewEmailAcceptance(recordId: string, decision: 'aprovado' | 'reprovado') {
    if (!orderId) return
    setAcceptanceBusy(true)
    try {
      const author = currentAccessContext().userName
      await orderAcceptanceService.reviewEmailAcceptance(orderId, recordId, decision, author)
      toast({
        title:
          decision === 'aprovado' ? 'Aceite por e-mail aprovado.' : 'Aceite por e-mail reprovado.',
      })
      await reload()
      onOrderChanged()
    } catch (error) {
      toast({
        title: actionErrorMessage(error, 'Não foi possível avaliar o aceite por e-mail.'),
        variant: 'destructive',
      })
    } finally {
      setAcceptanceBusy(false)
    }
  }

  /** Tratativa que resolve a pendência de aceite (quem executou registra). */
  async function handleResolveAcceptancePendency(pendencyId: string, resolution: string) {
    if (!orderId) return
    setAcceptanceBusy(true)
    try {
      const author = currentAccessContext().userName
      await orderAcceptanceService.resolvePendency(orderId, pendencyId, resolution, author)
      toast({ title: 'Tratativa registrada e pendência resolvida.' })
      await reload()
      onOrderChanged()
    } catch (error) {
      toast({
        title: actionErrorMessage(error, 'Não foi possível registrar a tratativa.'),
        variant: 'destructive',
      })
    } finally {
      setAcceptanceBusy(false)
    }
  }

  async function handleDecide(itemId: string, decision: 'Aprovado' | 'Recusado') {
    if (!orderId) return
    setBusyItem(true)
    try {
      await orderService.decideAdditionalItem(orderId, itemId, decision)
      toast({
        title: decision === 'Aprovado' ? 'Item adicional aprovado.' : 'Item adicional recusado.',
      })
      await reload()
      onOrderChanged()
    } catch (error) {
      toast({
        title:
          error instanceof PermissionDeniedError
            ? 'Você não tem permissão para decidir itens adicionais.'
            : 'Não foi possível registrar a decisão.',
        variant: 'destructive',
      })
    } finally {
      setBusyItem(false)
    }
  }

  async function handleRequestItem(event: React.FormEvent) {
    event.preventDefault()
    if (!orderId || !itemDescription.trim()) return
    setBusyItem(true)
    try {
      const hours = Number(itemHours.replace(',', '.'))
      await orderService.requestAdditionalItem(orderId, {
        description: itemDescription,
        hours: Number.isFinite(hours) && hours > 0 ? hours : undefined,
      })
      toast({ title: 'Item adicional registrado para aprovação do Comercial.' })
      setItemDescription('')
      setItemHours('')
      await reload()
      onOrderChanged()
    } catch {
      toast({
        title: 'Não foi possível registrar o item adicional.',
        variant: 'destructive',
      })
    } finally {
      setBusyItem(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-mono">{order ? order.id : 'Ordem de serviço'}</DialogTitle>
          <DialogDescription>
            {order
              ? `${order.clientName ?? 'Cliente não informado'}${order.plantName ? ` · ${order.plantName}` : ''}`
              : 'Carregando detalhes da ordem…'}
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <p className="flex items-center gap-2 py-6 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Carregando…
          </p>
        ) : !order ? (
          <p role="alert" className="py-6 text-sm text-destructive">
            Ordem de serviço não encontrada ou indisponível para o seu perfil.
          </p>
        ) : (
          <div className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={order.status} />
              <span className="text-sm text-muted-foreground">
                Abertura {formatDate(order.openedAt)} · Prazo {formatDate(order.deadline)}
              </span>
            </div>

            <Tabs defaultValue="atendimento">
              <TabsList aria-label="Seções da ordem de serviço">
                <TabsTrigger value="atendimento">Atendimento</TabsTrigger>
                <TabsTrigger value="execucao">Execução</TabsTrigger>
                <TabsTrigger value="fechamento">Fechamento</TabsTrigger>
              </TabsList>

              {/* ---------------------- Aba Atendimento ---------------------- */}
              <TabsContent value="atendimento" className="mt-4 space-y-6">
                <section aria-labelledby="order-client-heading">
                  <h3
                    id="order-client-heading"
                    className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted-foreground"
                  >
                    <ReceiptText className="size-4" aria-hidden="true" />
                    Cliente e endereço
                  </h3>
                  <dl className="mt-3 space-y-2.5">
                    <InfoRow label="Cliente">{order.clientName ?? 'Cliente não informado'}</InfoRow>
                    {order.clientCnpj && <InfoRow label="CNPJ">{order.clientCnpj}</InfoRow>}
                    {order.plantName && <InfoRow label="Planta">{order.plantName}</InfoRow>}
                    {(order.plantAddress || order.location) && (
                      <InfoRow label="Endereço">{order.plantAddress ?? order.location}</InfoRow>
                    )}
                    <InfoRow label="Tipo de serviço">{order.type}</InfoRow>
                    {order.modality && <InfoRow label="Modalidade">{order.modality}</InfoRow>}
                  </dl>
                  <p className="mt-3 text-sm text-foreground">{order.description}</p>
                </section>

                {proposal && (
                  <section
                    aria-labelledby="order-proposal-heading"
                    className="rounded-xl border border-border bg-muted/25 p-4"
                  >
                    <h3
                      id="order-proposal-heading"
                      className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted-foreground"
                    >
                      <ReceiptText className="size-4" aria-hidden="true" />
                      Proposta
                    </h3>
                    <dl className="mt-3 space-y-2.5">
                      {proposal.proposalNumber && (
                        <InfoRow label="Nº da proposta">{proposal.proposalNumber}</InfoRow>
                      )}
                      {proposal.erpOrderNumber && (
                        <InfoRow label="Nº da OS no M8">{proposal.erpOrderNumber}</InfoRow>
                      )}
                      {proposal.salesperson && (
                        <InfoRow label="Vendedor">{proposal.salesperson}</InfoRow>
                      )}
                      {proposal.contractedScope && (
                        <InfoRow label="Escopo contratado">{proposal.contractedScope}</InfoRow>
                      )}
                      {proposal.plannedHours !== undefined && (
                        <InfoRow label="Horas previstas">{proposal.plannedHours} h</InfoRow>
                      )}
                      {proposal.plannedTravelHours !== undefined && (
                        <InfoRow label="Deslocamento previsto">
                          {proposal.plannedTravelHours} h
                        </InfoRow>
                      )}
                      {proposal.value !== undefined && (
                        <InfoRow label="Valor">{formatCurrency(proposal.value)}</InfoRow>
                      )}
                    </dl>
                  </section>
                )}

                {seesTriage && order.status === 'Aberta' && (
                  <TriagePanel
                    triage={triage}
                    loading={triageLoading}
                    canOperate={canOperateTriage}
                    busy={triageBusy}
                    answers={triageAnswers}
                    note={triageNote}
                    onAnswerChange={(questionId, answer) =>
                      setTriageAnswers((current) => ({ ...current, [questionId]: answer }))
                    }
                    onNoteChange={setTriageNote}
                    onRecord={(outcome) => void handleRecordTriage(outcome)}
                  />
                )}

                {/* Diagnóstico assistido por IA (Groq): sugestões só com
                   confirmação explícita do técnico antes de gravar. */}
                <AiDiagnosisSection order={order} onOrderChanged={() => void reload()} />

                <section aria-labelledby="order-history-heading">
                  <h3
                    id="order-history-heading"
                    className="text-sm font-bold uppercase tracking-wide text-muted-foreground"
                  >
                    Histórico
                  </h3>
                  <ol className="mt-3 space-y-2 border-l border-border pl-4" role="list">
                    {order.history.map((entry) => (
                      <li key={entry.id} className="text-sm">
                        <p className="text-foreground">
                          <strong>{entry.author}</strong> {entry.event}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDateTime(entry.date)}
                        </p>
                      </li>
                    ))}
                  </ol>
                </section>

                {/* Sugestão de técnico: só para Gestor e Líder Técnico. Nota por
                   habilidade, distância, certificações e carga; confirmação é do
                   Líder Técnico. Gestor acompanha em leitura. */}
                {(profile === 'lider' || profile === 'gestor') && (
                  <section aria-labelledby="order-suggestion-outer-heading">
                    <h3 id="order-suggestion-outer-heading" className="sr-only">
                      Sugestão de técnico para a OS
                    </h3>
                    <TechnicianSuggestionSection
                      order={order}
                      canConfirm={profile === 'lider'}
                      onOrderChanged={() => {
                        onOrderChanged()
                        void reload()
                      }}
                    />
                  </section>
                )}
              </TabsContent>

              {/* ----------------------- Aba Execução ----------------------- */}
              <TabsContent value="execucao" className="mt-4 space-y-6">
                {/* Peças usadas e horas trabalhadas, salvas na OS antes do envio. */}
                <section aria-labelledby="order-execution-log-heading">
                  <h3
                    id="order-execution-log-heading"
                    className="text-sm font-bold uppercase tracking-wide text-muted-foreground"
                  >
                    Peças usadas e horas trabalhadas
                  </h3>
                  <div className="mt-3">
                    <ExecutionLogForm
                      partsUsed={order.partsUsed ?? []}
                      workHours={order.workHours}
                      typicalParts={typicalParts}
                      canEdit={canAttachDeliverables}
                      busy={execLogBusy}
                      onSave={(parts, hours) => void handleSaveExecutionLog(parts, hours)}
                    />
                  </div>
                </section>

                <section aria-labelledby="order-extras-heading">
                  <h3
                    id="order-extras-heading"
                    className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted-foreground"
                  >
                    <ClipboardList className="size-4" aria-hidden="true" />
                    Itens adicionais
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Tudo que sair do escopo contratado é registrado aqui e depende de aprovação do
                    Comercial.
                  </p>
                  {order.additionalItems && order.additionalItems.length > 0 ? (
                    <ul className="mt-3 space-y-2" role="list">
                      {order.additionalItems.map((item) => (
                        <AdditionalItemRow
                          key={item.id}
                          item={item}
                          canDecide={canDecideItems}
                          busy={busyItem}
                          onDecide={(itemId, decision) => void handleDecide(itemId, decision)}
                        />
                      ))}
                    </ul>
                  ) : (
                    <p className="mt-3 rounded-xl border border-dashed border-border bg-muted/35 p-4 text-center text-sm text-muted-foreground">
                      Nenhum item adicional registrado nesta ordem.
                    </p>
                  )}
                </section>

                <form onSubmit={handleRequestItem} className="space-y-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="additional-item-description">
                      Solicitar item adicional (fora do escopo)
                    </Label>
                    <Textarea
                      id="additional-item-description"
                      value={itemDescription}
                      onChange={(event) => setItemDescription(event.target.value)}
                      placeholder="Descreva o serviço ou peça solicitada fora do escopo contratado…"
                      rows={2}
                    />
                  </div>
                  <div className="flex items-end gap-2">
                    <div className="w-32 space-y-1.5">
                      <Label htmlFor="additional-item-hours">Horas (opcional)</Label>
                      <Input
                        id="additional-item-hours"
                        inputMode="decimal"
                        value={itemHours}
                        onChange={(event) => setItemHours(event.target.value)}
                      />
                    </div>
                    <Button type="submit" size="sm" disabled={busyItem || !itemDescription.trim()}>
                      {busyItem && (
                        <Loader2 className="mr-1 size-4 animate-spin" aria-hidden="true" />
                      )}
                      Registrar item
                    </Button>
                  </div>
                </form>

                {canExecuteOffline && (
                  <section aria-labelledby="order-offline-heading">
                    <h3
                      id="order-offline-heading"
                      className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted-foreground"
                    >
                      <WifiOff className="size-4" aria-hidden="true" />
                      Execução offline
                    </h3>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Trabalhe esta ordem sem internet: checklist, laudo, relatório e aceite ficam
                      salvos no aparelho e são enviados quando a conexão voltar.
                    </p>
                    <div className="mt-3">
                      <OfflineExecutionPanel orderId={order.id} onSynced={() => void reload()} />
                    </div>
                  </section>
                )}
              </TabsContent>

              {/* ---------------------- Aba Fechamento ---------------------- */}
              <TabsContent value="fechamento" className="mt-4 space-y-6">
                {/* Relatório de Serviço (RS): gerado da OS ou importado (Plantec);
                   devolução é exclusiva do Líder Técnico. Regra no serviço. */}
                <section aria-labelledby="order-service-report-heading">
                  <h3
                    id="order-service-report-heading"
                    className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted-foreground"
                  >
                    <FileText className="size-4" aria-hidden="true" />
                    Relatório de Serviço
                  </h3>
                  <div className="mt-3">
                    <ServiceReportSection
                      order={order}
                      canEdit={canAttachDeliverables}
                      canReturn={profile === 'lider'}
                      busy={submitBusy}
                      onOrderChanged={() => {
                        onOrderChanged()
                        void reload()
                      }}
                    />
                  </div>
                </section>

                {/* Laudos de Calibração: um por sensor calibrado; só existe em
                   OS com calibração. Regra no serviço de laudos. */}
                {orderNeedsCalibration(order) && (
                  <section aria-labelledby="order-calibration-reports-heading">
                    <h3
                      id="order-calibration-reports-heading"
                      className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted-foreground"
                    >
                      <FileText className="size-4" aria-hidden="true" />
                      Laudos de Calibração
                    </h3>
                    <div className="mt-3">
                      <CalibrationReportsSection
                        order={order}
                        canEdit={canAttachDeliverables}
                        canReturn={profile === 'lider'}
                        onOrderChanged={() => {
                          onOrderChanged()
                          void reload()
                        }}
                      />
                    </div>
                  </section>
                )}

                {/* Aceite incontestável do cliente: assinatura direta (1ª opção)
                   ou e-mail (risco maior, aprovação do Líder); ressalvas viram
                   pendências que bloqueiam a conclusão. Regra no serviço. */}
                <section aria-labelledby="order-acceptance-heading">
                  <h3
                    id="order-acceptance-heading"
                    className="text-sm font-bold uppercase tracking-wide text-muted-foreground"
                  >
                    Aceite do cliente
                  </h3>
                  <div className="mt-3">
                    <AcceptanceSection
                      order={order}
                      canCollect={canAttachDeliverables}
                      canReview={canReviewDeliverables}
                      busy={acceptanceBusy}
                      onAcceptanceSaved={() => {
                        onOrderChanged()
                        void reload()
                      }}
                      onReviewEmail={(recordId, decision) =>
                        void handleReviewEmailAcceptance(recordId, decision)
                      }
                      onResolvePendency={(pendencyId, resolution) =>
                        void handleResolveAcceptancePendency(pendencyId, resolution)
                      }
                    />
                  </div>
                </section>

                {/* Quadro de Entregáveis: relatório + aceite sempre; um laudo por
                   sensor calibrado. Regra 100% na camada de serviços. */}
                <section aria-labelledby="order-deliverables-heading">
                  <h3
                    id="order-deliverables-heading"
                    className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted-foreground"
                  >
                    <FileCheck2 className="size-4" aria-hidden="true" />
                    Entregáveis
                  </h3>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Quem executa anexa os entregáveis; o Gestor e o Líder Técnico validam ou
                    devolvem com justificativa.
                  </p>
                  {order.status === 'Concluída' && order.validationPending === false && (
                    <p
                      role="status"
                      className="mt-2 inline-flex items-center gap-1 rounded-full bg-[#2E7D32]/10 px-3 py-1 text-xs font-bold text-[#2E7D32]"
                    >
                      <Check className="size-4" aria-hidden="true" />
                      Validada
                    </p>
                  )}
                  <div className="mt-3">
                    <DeliverablesBoard
                      items={deliverableItemsFor(order)}
                      canAttach={canAttachDeliverables}
                      canReview={canReviewDeliverables}
                      busyItemId={busyDeliverableId}
                      onAttach={(itemId, fileName) =>
                        void handleAttachDeliverable(itemId, fileName)
                      }
                      onValidate={(itemId) => void handleValidateDeliverable(itemId)}
                      onReturn={(itemId, reason) => void handleReturnDeliverable(itemId, reason)}
                    />
                  </div>
                </section>

                {/* Enviar para conferência: só com checklist completo e todos os
                   entregáveis anexados; faltando algo, a lista vem em vermelho. */}
                {canAttachDeliverables && (
                  <section
                    aria-labelledby="order-submit-review-heading"
                    className="rounded-xl border border-border bg-muted/25 p-4"
                  >
                    <h3
                      id="order-submit-review-heading"
                      className="text-sm font-bold uppercase tracking-wide text-muted-foreground"
                    >
                      Envio para conferência
                    </h3>
                    {(() => {
                      const readiness = executionReviewReadiness(order)
                      if (readiness.ready) {
                        return (
                          <div className="mt-3 flex flex-wrap items-center gap-3">
                            <Button
                              type="button"
                              disabled={submitBusy}
                              onClick={() => void handleSubmitForReview()}
                            >
                              {submitBusy ? (
                                <Loader2
                                  className="mr-1.5 size-4 animate-spin"
                                  aria-hidden="true"
                                />
                              ) : (
                                <Send className="mr-1.5 size-4" aria-hidden="true" />
                              )}
                              Enviar para conferência
                            </Button>
                            <p className="text-xs text-muted-foreground">
                              A conclusão da OS continua sendo exclusiva do Gestor/Líder Técnico.
                            </p>
                          </div>
                        )
                      }
                      return (
                        <div className="mt-3 space-y-3">
                          <div
                            role="alert"
                            className="rounded-lg border border-[#C62828]/30 bg-[#C62828]/[0.08] px-3 py-2 text-sm text-[#B32222]"
                          >
                            <p className="font-semibold">
                              <AlertTriangle
                                className="mr-1 inline size-4 align-[-3px]"
                                aria-hidden="true"
                              />
                              Faltando para enviar para conferência:
                            </p>
                            <ul className="mt-1 list-inside list-disc" role="list">
                              {readiness.missing.map((label) => (
                                <li key={label}>{label}</li>
                              ))}
                            </ul>
                          </div>
                          <div className="flex flex-wrap items-center gap-3">
                            <Button type="button" disabled aria-disabled="true">
                              <Send className="mr-1.5 size-4" aria-hidden="true" />
                              Enviar para conferência
                            </Button>
                            {order.status !== 'Em execução' && (
                              <Button
                                type="button"
                                variant="outline"
                                disabled={submitBusy}
                                onClick={() => void handleMarkAwaitingDeliverables()}
                              >
                                Marcar como &ldquo;Em execução&rdquo;
                              </Button>
                            )}
                          </div>
                        </div>
                      )
                    })()}
                  </section>
                )}

                {/* Painel de Conferência (Líder Técnico): relatório, laudos e
                   aceite lado a lado, com validar/devolver e aval do Gestor.
                   Só aparece quando a OS está em conferência. */}
                {showReviewPanel && (
                  <section aria-labelledby="order-review-heading">
                    <h3
                      id="order-review-heading"
                      className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted-foreground"
                    >
                      <ClipboardList className="size-4" aria-hidden="true" />
                      Conferência do Líder Técnico
                    </h3>
                    <div className="mt-3">
                      <ReviewPanel
                        order={order}
                        busy={busyDeliverableId !== null || submitBusy}
                        onValidate={(itemId) => void handleReviewValidate(itemId)}
                        onReturn={(itemId, reason) => void handleReviewReturn(itemId, reason)}
                        onRequestAssessment={() => void handleRequestManagerReview()}
                        onGiveAssessment={(decision, comment) =>
                          void handleGiveManagerReview(decision, comment)
                        }
                      />
                    </div>
                  </section>
                )}
              </TabsContent>
            </Tabs>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
