/**
 * Seção "Relatório de Serviço (RS)" do diálogo de detalhes da OS.
 * Botões para gerar RS e importar o PDF do Plantec; painel de revisão/preview
 * antes de confirmar (importação exige aprovação); download do PDF offline;
 * status do RS; devolução pelo Líder Técnico (com justificativa).
 *
 * A confirmação do RS anexa o entregável "Relatório de serviço" no quadro
 * de Entregáveis — feito na camada de serviços (serviceReportService).
 */
import { useRef, useState } from 'react'
import { AlertTriangle, Check, Download, FileText, Loader2, Undo2, Upload, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Badge } from '@/components/ui/badge'
import { useProfile } from '@/contexts/ProfileContext'
import { useToast } from '@/hooks/use-toast'
import { PermissionDeniedError } from '@/services/accessControl'
import { ValidationError } from '@/services/clientService'
import { offlineService } from '@/services/offlineService'
import { REPORT_TIME_LABELS, serviceReportService } from '@/services/serviceReport'
import { downloadServiceReportPdf } from '@/services/serviceReportPdf'
import type { ServiceOrder, ServiceReportModel, ReportJournalDay } from '@/data/exampleData'

const REPORT_STATUS_STYLES: Record<ServiceReportModel['status'], string> = {
  rascunho: 'bg-[#E0A100]/15 text-[#7A5800]',
  confirmado: 'bg-[#2E7D32]/10 text-[#2E7D32]',
  devolvido: 'bg-[#C62828]/10 text-[#B32222]',
}

const REPORT_STATUS_LABELS: Record<ServiceReportModel['status'], string> = {
  rascunho: 'Rascunho',
  confirmado: 'Confirmado',
  devolvido: 'Devolvido para correção',
}

function ReportStatusBadge({ status }: { status: ServiceReportModel['status'] }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${REPORT_STATUS_STYLES[status]}`}
    >
      {REPORT_STATUS_LABELS[status]}
    </span>
  )
}

/** Um dia do diário, com data + dia da semana e tipo de tempo por registro. */
function JournalDayEditor({
  day,
  disabled,
  onChange,
}: {
  day: ReportJournalDay
  disabled: boolean
  onChange: (next: ReportJournalDay) => void
}) {
  const [year, month, dayOfMonth] = day.date.split('-').map(Number)
  const weekday = new Date(year, (month ?? 1) - 1, dayOfMonth ?? 1).toLocaleDateString('pt-BR', {
    weekday: 'long',
  })
  const label = `${day.date.split('-').reverse().join('/')} (${weekday.charAt(0).toUpperCase()}${weekday.slice(1)})`

  return (
    <div className="rounded-lg border border-border bg-muted/25 p-3">
      <p className="text-sm font-semibold text-foreground">{label}</p>
      <ul className="mt-2 space-y-2" role="list">
        {day.entries.map((entry) => (
          <li key={entry.id} className="flex flex-wrap items-center gap-2">
            <Input
              value={entry.description}
              disabled={disabled}
              aria-label={`Registro do dia ${day.date}`}
              onChange={(event) =>
                onChange({
                  ...day,
                  entries: day.entries.map((item) =>
                    item.id === entry.id ? { ...item, description: event.target.value } : item,
                  ),
                })
              }
              className="min-w-0 flex-1"
            />
            <select
              aria-label="Tipo de tempo"
              disabled={disabled}
              value={entry.timeType}
              onChange={(event) =>
                onChange({
                  ...day,
                  entries: day.entries.map((item) =>
                    item.id === entry.id
                      ? { ...item, timeType: event.target.value as typeof entry.timeType }
                      : item,
                  ),
                })
              }
              className="h-9 rounded-md border border-input bg-background px-2 text-sm"
            >
              {Object.entries(REPORT_TIME_LABELS).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {!disabled && day.entries.length > 1 && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                aria-label="Remover registro"
                onClick={() =>
                  onChange({
                    ...day,
                    entries: day.entries.filter((item) => item.id !== entry.id),
                  })
                }
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            )}
          </li>
        ))}
      </ul>
      {!disabled && (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="mt-2"
          onClick={() =>
            onChange({
              ...day,
              entries: [
                ...day.entries,
                {
                  id: `e${Date.now()}`,
                  description: '',
                  timeType: 'execução',
                },
              ],
            })
          }
        >
          Adicionar registro
        </Button>
      )}
    </div>
  )
}

export function ServiceReportSection({
  order,
  canEdit,
  canReturn,
  busy,
  onOrderChanged,
}: {
  order: ServiceOrder
  canEdit: boolean
  canReturn: boolean
  busy: boolean
  onOrderChanged: () => void
}) {
  const { toast } = useToast()
  const { profile } = useProfile()
  const report = order.serviceReport ?? null
  const [working, setWorking] = useState(false)
  const [returnOpen, setReturnOpen] = useState(false)
  const [returnReason, setReturnReason] = useState('')
  const [returnBusy, setReturnBusy] = useState(false)
  // Painel de revisão: o rascunho em edição (importação exige aprovação).
  const [reviewDraft, setReviewDraft] = useState<ServiceReportModel | null>(null)
  const [reviewBusy, setReviewBusy] = useState(false)
  const [journal, setJournal] = useState<ReportJournalDay[]>([])
  const importInputRef = useRef<HTMLInputElement>(null)
  const [offlineImporting, setOfflineImporting] = useState(false)

  const setBusy = (value: boolean) => {
    setWorking(value)
  }

  async function runAction(action: () => Promise<void>, fallbackError: string) {
    setBusy(true)
    try {
      await action()
    } catch (error) {
      toast({
        title:
          error instanceof PermissionDeniedError || error instanceof ValidationError
            ? error.message
            : fallbackError,
        variant: 'destructive',
      })
    } finally {
      setBusy(false)
    }
  }

  async function handleGenerate() {
    if (!order.id) return
    await runAction(async () => {
      const updated = await serviceReportService.generateDraft(order.id)
      onOrderChanged()
      const next = updated.serviceReport
      if (next) {
        setReviewDraft(next)
        setJournal(next.journal)
      }
      toast({ title: `RS ${next?.number ?? ''} gerado — revise antes de confirmar.` })
    }, 'Não foi possível gerar o Relatório de Serviço.')
  }

  async function handleImport(file: File) {
    if (!order.id) return
    try {
      setWorking(true)
      const updated = await serviceReportService.importFromPlantec(order.id, file)
      onOrderChanged()
      const next = updated.serviceReport
      if (next) {
        setReviewDraft(next)
        setJournal(next.journal)
      }
      toast({ title: 'Relatório do Plantec importado — revise antes de confirmar.' })
    } catch (error) {
      toast({
        title:
          error instanceof PermissionDeniedError || error instanceof ValidationError
            ? error.message
            : 'Não foi possível importar o relatório do Plantec.',
        variant: 'destructive',
      })
    } finally {
      setWorking(false)
    }
  }

  /** Importação OFFLINE: rascunho na fila do IndexedDB, gravado na sincronização. */
  async function handleOfflineImport(file: File) {
    try {
      setOfflineImporting(true)
      const draft = await serviceReportService.buildImportDraft(order.id, file)
      await offlineService.queueOfflineReportImport(order.id, draft)
      toast({
        title: 'Relatório importado offline: será gravado quando a conexão voltar.',
      })
    } catch (error) {
      toast({
        title:
          error instanceof ValidationError ? error.message : 'Não foi possível importar offline.',
        variant: 'destructive',
      })
    } finally {
      setOfflineImporting(false)
    }
  }

  async function handleConfirm() {
    if (!reviewDraft) return
    setReviewBusy(true)
    try {
      await serviceReportService.confirm(order.id, { ...reviewDraft, journal })
      toast({ title: 'RS confirmado e entregável anexado no quadro.' })
      setReviewDraft(null)
      onOrderChanged()
    } catch (error) {
      toast({
        title:
          error instanceof PermissionDeniedError || error instanceof ValidationError
            ? error.message
            : 'Não foi possível confirmar o RS.',
        variant: 'destructive',
      })
    } finally {
      setReviewBusy(false)
    }
  }

  async function handleSaveDraft() {
    if (!reviewDraft) return
    setReviewBusy(true)
    try {
      await serviceReportService.saveDraft(order.id, { ...reviewDraft, journal })
      toast({ title: 'Rascunho do RS salvo.' })
      setReviewDraft(null)
      onOrderChanged()
    } catch (error) {
      toast({
        title:
          error instanceof PermissionDeniedError || error instanceof ValidationError
            ? error.message
            : 'Não foi possível salvar o rascunho.',
        variant: 'destructive',
      })
    } finally {
      setReviewBusy(false)
    }
  }

  async function handleReturn() {
    const reason = returnReason.trim()
    if (!reason) return
    setReturnBusy(true)
    try {
      await serviceReportService.returnReport(order.id, reason)
      toast({ title: 'RS devolvido para correção.' })
      setReturnOpen(false)
      setReturnReason('')
      onOrderChanged()
    } catch (error) {
      toast({
        title:
          error instanceof PermissionDeniedError || error instanceof ValidationError
            ? error.message
            : 'Não foi possível devolver o RS.',
        variant: 'destructive',
      })
    } finally {
      setReturnBusy(false)
    }
  }

  const editLocked = report?.status === 'confirmado'
  const isTechnician = profile === 'tecnico' || profile === 'parceiro'
  const canModify = canEdit && !editLocked
  const canStart = canModify && !report

  // Painel de revisão/preview do rascunho (gerado ou importado).
  if (reviewDraft) {
    return (
      <div className="rounded-xl border border-border bg-background p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <FileText className="size-4" aria-hidden="true" />
            Revisão do {reviewDraft.number}
            {reviewDraft.source === 'plantec' && (
              <span className="text-xs font-normal text-muted-foreground">
                · importado do Plantec
                {reviewDraft.importFileName ? ` (${reviewDraft.importFileName})` : ''}
              </span>
            )}
          </p>
          <ReportStatusBadge status={reviewDraft.status} />
        </div>

        <dl className="mt-3 grid gap-x-4 gap-y-1 text-sm sm:grid-cols-2">
          <div>
            <dt className="font-medium">Cliente</dt>
            <dd>{reviewDraft.clientName}</dd>
          </div>
          <div>
            <dt className="font-medium">Unidade</dt>
            <dd>{reviewDraft.plantName}</dd>
          </div>
          <div>
            <dt className="font-medium">Técnico</dt>
            <dd>{reviewDraft.technicianName}</dd>
          </div>
          <div>
            <dt className="font-medium">Nº da OS</dt>
            <dd className="font-mono">{reviewDraft.orderNumber}</dd>
          </div>
          <div>
            <dt className="font-medium">Título</dt>
            <dd>{reviewDraft.title}</dd>
          </div>
          <div>
            <dt className="font-medium">Período</dt>
            <dd>
              {reviewDraft.periodStart ?? '—'} a {reviewDraft.periodEnd ?? '—'}
            </dd>
          </div>
        </dl>

        {reviewDraft.equipment.length > 0 && (
          <div className="mt-3">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Equipamentos
            </p>
            <ul className="mt-1 list-inside list-disc text-sm" role="list">
              {reviewDraft.equipment.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4">
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
            Diário
          </p>
          <div className="mt-2 space-y-3">
            {journal.map((day, index) => (
              <JournalDayEditor
                key={day.id}
                day={day}
                disabled={!canModify}
                onChange={(next) =>
                  setJournal((current) => current.map((item, i) => (i === index ? next : item)))
                }
              />
            ))}
          </div>
        </div>

        {reviewDraft.figures.length > 0 && (
          <div className="mt-4">
            <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
              Figuras
            </p>
            <ul className="mt-1 list-inside list-decimal text-sm" role="list">
              {reviewDraft.figures.map((figure, index) => (
                <li key={figure.id}>
                  Fig.{index + 1}: {figure.caption}
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="mt-4 space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="report-considerations">Considerações do cliente</Label>
            <Textarea
              id="report-considerations"
              value={reviewDraft.clientConsiderations ?? ''}
              disabled={!canModify}
              onChange={(event) =>
                setReviewDraft({ ...reviewDraft, clientConsiderations: event.target.value })
              }
              rows={2}
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="report-signer-name">Nome (assinatura)</Label>
              <Input
                id="report-signer-name"
                value={reviewDraft.signerName ?? ''}
                disabled={!canModify}
                autoComplete="off"
                onChange={(event) =>
                  setReviewDraft({ ...reviewDraft, signerName: event.target.value })
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="report-signer-role">Cargo/Função</Label>
              <Input
                id="report-signer-role"
                value={reviewDraft.signerRole ?? ''}
                disabled={!canModify}
                autoComplete="off"
                onChange={(event) =>
                  setReviewDraft({ ...reviewDraft, signerRole: event.target.value })
                }
              />
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {canModify && (
            <>
              <Button type="button" disabled={reviewBusy} onClick={() => void handleConfirm()}>
                {reviewBusy ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="mr-1.5 size-4" aria-hidden="true" />
                )}
                Confirmar RS
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={reviewBusy}
                onClick={() => void handleSaveDraft()}
              >
                Salvar rascunho
              </Button>
              <Button type="button" variant="ghost" onClick={() => setReviewDraft(null)}>
                Descartar revisão
              </Button>
            </>
          )}
          {!canModify && (
            <p className="text-xs text-muted-foreground">
              Somente leitura: seu perfil não edita o RS nesta etapa.
            </p>
          )}
        </div>
      </div>
    )
  }

  // Sem painel de revisão aberto: estado atual do RS.
  return (
    <div className="rounded-xl border border-border bg-muted/25 p-4">
      {!report ? (
        <>
          <p className="text-sm text-muted-foreground">
            Nenhum Relatório de Serviço gerado para esta OS ainda.
          </p>
          {canStart && (
            <div className="mt-3 flex flex-wrap items-center gap-2">
              <Button type="button" disabled={working} onClick={() => void handleGenerate()}>
                {working ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <FileText className="mr-1.5 size-4" aria-hidden="true" />
                )}
                Gerar RS
              </Button>
              <Button
                type="button"
                variant="outline"
                disabled={working || offlineImporting}
                onClick={() => importInputRef.current?.click()}
              >
                {working || offlineImporting ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="mr-1.5 size-4" aria-hidden="true" />
                )}
                Importar do Plantec
              </Button>
              <input
                ref={importInputRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                aria-label="Importar relatório do Plantec (PDF)"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (!file) return
                  // Sem sinal: o rascunho segue para a fila offline (IndexedDB)
                  // e é gravado na OS quando a sincronização rodar.
                  if (typeof navigator !== 'undefined' && !navigator.onLine) {
                    void handleOfflineImport(file)
                  } else {
                    void handleImport(file)
                  }
                }}
              />
            </div>
          )}
        </>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <FileText className="size-4" aria-hidden="true" />
              <span className="font-mono">{report.number}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {report.source === 'plantec'
                  ? `importado do Plantec${report.importFileName ? ` (${report.importFileName})` : ''}`
                  : 'gerado pela OS'}
              </span>
            </p>
            <ReportStatusBadge status={report.status} />
          </div>

          {report.status === 'devolvido' && report.returnReason && (
            <div
              role="alert"
              className="mt-3 rounded-lg border border-[#C62828]/30 bg-[#C62828]/[0.08] px-3 py-2 text-sm text-[#B32222]"
            >
              <p className="font-semibold">
                <AlertTriangle className="mr-1 inline size-4 align-[-3px]" aria-hidden="true" />
                Devolvido por {report.returnedBy}:
              </p>
              <p>{report.returnReason}</p>
            </div>
          )}

          <p className="mt-2 text-sm text-foreground">{report.title}</p>
          <p className="text-xs text-muted-foreground">
            {report.clientName} · {report.plantName} · {report.journal.length} dia(s) no diário ·{' '}
            {report.figures.length} figura(s)
          </p>

          <div className="mt-3 flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={working}
              onClick={() => {
                try {
                  downloadServiceReportPdf(report)
                } catch {
                  toast({
                    title: 'Não foi possível gerar o PDF.',
                    variant: 'destructive',
                  })
                }
              }}
            >
              <Download className="mr-1.5 size-4" aria-hidden="true" />
              Baixar PDF
            </Button>
            {canModify && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={working}
                onClick={() => {
                  setReviewDraft(report)
                  setJournal(report.journal)
                }}
              >
                Revisar / editar
              </Button>
            )}
            {isTechnician && report.status === 'confirmado' && (
              <p className="text-xs text-muted-foreground">
                RS confirmado: a edição pelo técnico está travada.
              </p>
            )}
            {canReturn && report.status === 'confirmado' && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={returnBusy}
                onClick={() => setReturnOpen(true)}
              >
                <Undo2 className="mr-1.5 size-4" aria-hidden="true" />
                Devolver para correção
              </Button>
            )}
          </div>

          {returnOpen && (
            <div className="mt-3 space-y-2 rounded-lg border border-border bg-background p-3">
              <Label htmlFor="report-return-reason">Justificativa da devolução</Label>
              <Textarea
                id="report-return-reason"
                value={returnReason}
                onChange={(event) => setReturnReason(event.target.value)}
                rows={2}
                placeholder="Descreva o que precisa ser corrigido no RS…"
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  disabled={returnBusy || !returnReason.trim()}
                  onClick={() => void handleReturn()}
                >
                  Confirmar devolução
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => setReturnOpen(false)}
                >
                  Cancelar
                </Button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
