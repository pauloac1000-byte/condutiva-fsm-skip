/**
 * Seção "Laudos de Calibração" do diálogo de Detalhes da OS.
 *
 * Um laudo por sensor calibrado (pontos do quadro de Entregáveis, chave
 * "laudo:<sensorId>"). O técnico anexa o PDF do laudo, o texto é extraído
 * client-side e auto-completa o painel de revisão; ao confirmar, o laudo é
 * gravado na OS, o entregável correspondente fica anexado e divergências de
 * empresa/unidade geram alerta para Gestor/Líder. Confirmado, o laudo fica
 * travado: correção apenas por devolução do Líder Técnico.
 *
 * A seção só é montada quando a OS exige calibração (sensores calibrados).
 */
import { useRef, useState } from 'react'
import { AlertTriangle, Check, FileText, Loader2, Upload, Undo2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { useToast } from '@/hooks/use-toast'
import {
  CALIBRATION_AGGREGATE_OPTIONS,
  CALIBRATION_METHOD_OPTIONS,
  CALIBRATION_PROBE_KINDS,
  CALIBRATION_PROBE_TARGETS,
  calibrationReportService,
  calibrationReportWarnings,
  calibrationStatusLabel,
  formatCalibrationDate,
  missingCalibrationReportLabels,
  type CalibrationReportInput,
} from '@/services/calibrationReport'
import { PermissionDeniedError } from '@/services/accessControl'
import { ValidationError } from '@/services/clientService'
import type {
  CalibrationNaValue,
  CalibrationProbeKind,
  CalibrationProbeTarget,
  CalibrationReportRecord,
  ServiceOrder,
  ServiceReportStatus,
} from '@/data/exampleData'

/* ------------------------------------------------------------------ */
/* Helpers de UI                                                       */
/* ------------------------------------------------------------------ */

function StatusBadge({ status }: { status: ServiceReportStatus }) {
  const styles: Record<ServiceReportStatus, string> = {
    rascunho: 'bg-muted text-muted-foreground',
    confirmado: 'bg-[#B9D232]/20 text-[#5A6B00]',
    devolvido: 'bg-[#C62828]/10 text-[#B32222]',
  }
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-xs font-semibold ${styles[status] ?? styles.rascunho}`}
    >
      {calibrationStatusLabel(status)}
    </span>
  )
}

/** Campo de conclusão com a opção NA (não se aplica). */
function NaNumberField({
  id,
  label,
  field,
  disabled,
  onChange,
}: {
  id: string
  label: string
  field: CalibrationNaValue<number>
  disabled?: boolean
  onChange: (next: CalibrationNaValue<number>) => void
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        <label className="flex items-center gap-1 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={field.na}
            disabled={disabled}
            onChange={(event) => onChange({ na: event.target.checked, value: field.value })}
            className="size-3.5 accent-[#8A9A1B]"
          />
          NA
        </label>
      </div>
      <Input
        id={id}
        type="number"
        step="any"
        inputMode="decimal"
        disabled={disabled || field.na}
        value={field.na ? '' : String(field.value ?? '')}
        autoComplete="off"
        onChange={(event) => onChange({ na: false, value: Number.parseFloat(event.target.value) })}
      />
    </div>
  )
}

/** Campo de texto com a opção NA. */
function NaTextField({
  id,
  label,
  field,
  disabled,
  multiline,
  placeholder,
  onChange,
}: {
  id: string
  label: string
  field: CalibrationNaValue
  disabled?: boolean
  multiline?: boolean
  placeholder?: string
  onChange: (next: CalibrationNaValue) => void
}) {
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label htmlFor={id}>{label}</Label>
        <label className="flex items-center gap-1 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={field.na}
            disabled={disabled}
            onChange={(event) => onChange({ na: event.target.checked, value: field.value })}
            className="size-3.5 accent-[#8A9A1B]"
          />
          NA
        </label>
      </div>
      {multiline ? (
        <Textarea
          id={id}
          rows={2}
          disabled={disabled || field.na}
          value={field.na ? '' : field.value}
          placeholder={placeholder}
          onChange={(event) => onChange({ na: false, value: event.target.value })}
        />
      ) : (
        <Input
          id={id}
          disabled={disabled || field.na}
          value={field.na ? '' : field.value}
          placeholder={placeholder}
          autoComplete="off"
          onChange={(event) => onChange({ na: false, value: event.target.value })}
        />
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Painel de revisão do rascunho                                       */
/* ------------------------------------------------------------------ */

function ReviewPanel({
  order,
  draft,
  busy,
  onField,
  onConfirm,
  onSaveDraft,
  onDiscard,
}: {
  order: ServiceOrder
  draft: CalibrationReportInput
  busy: boolean
  onField: (patch: Partial<CalibrationReportInput>) => void
  onConfirm: () => void
  onSaveDraft: () => void
  onDiscard: () => void
}) {
  const isConcreto = draft.probeKind === 'concreto'
  const warnings = calibrationReportWarnings(draft, order)
  return (
    <div className="rounded-xl border border-border bg-background p-4">
      <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
        <FileText className="size-4" aria-hidden="true" />
        Revisão do laudo
        {draft.fileName && (
          <span className="text-xs font-normal text-muted-foreground">
            · extraído de {draft.fileName}
          </span>
        )}
      </p>
      <p className="mt-1 text-xs text-muted-foreground">
        Valores extraídos do PDF são sugestões — confira antes de confirmar.
      </p>

      {warnings.length > 0 && (
        <div
          role="alert"
          className="mt-3 rounded-lg border border-[#E0A100]/40 bg-[#E0A100]/10 px-3 py-2 text-sm text-[#7A5800]"
        >
          <p className="font-semibold">
            <AlertTriangle className="mr-1 inline size-4 align-[-3px]" aria-hidden="true" />
            Atenção:
          </p>
          <ul className="mt-1 list-inside list-disc" role="list">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        </div>
      )}

      <div className="mt-4 space-y-3">
        <div className="space-y-1.5">
          <Label htmlFor="cal-title">Título do laudo</Label>
          <Input
            id="cal-title"
            value={draft.title}
            autoComplete="off"
            onChange={(event) => onField({ title: event.target.value })}
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="cal-point">Ponto de instalação</Label>
            <Input
              id="cal-point"
              value={draft.point}
              autoComplete="off"
              onChange={(event) => onField({ point: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cal-product">Produto</Label>
            <Input
              id="cal-product"
              value={draft.product}
              autoComplete="off"
              onChange={(event) => onField({ product: event.target.value })}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="cal-probe-kind">Tipo de sonda</Label>
            <Select
              value={draft.probeKind}
              onValueChange={(value) =>
                onField({
                  probeKind: value as CalibrationProbeKind,
                  probeTarget: value === 'concreto' ? draft.probeTarget : undefined,
                  aggregateType: value === 'concreto' ? draft.aggregateType : undefined,
                })
              }
            >
              <SelectTrigger id="cal-probe-kind">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {CALIBRATION_PROBE_KINDS.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          {isConcreto && (
            <div className="space-y-1.5">
              <Label htmlFor="cal-probe-target">Alvo da sonda</Label>
              <Select
                value={draft.probeTarget ?? ''}
                onValueChange={(value) =>
                  onField({
                    probeTarget: value as CalibrationProbeTarget,
                    aggregateType: value === 'agregado' ? draft.aggregateType : undefined,
                  })
                }
              >
                <SelectTrigger id="cal-probe-target">
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  {CALIBRATION_PROBE_TARGETS.map((option) => (
                    <SelectItem key={option.value} value={option.value}>
                      {option.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          {isConcreto && draft.probeTarget === 'agregado' && (
            <div className="space-y-1.5">
              <Label htmlFor="cal-aggregate">Qual agregado</Label>
              <Input
                id="cal-aggregate"
                list="cal-aggregate-options"
                value={draft.aggregateType ?? ''}
                autoComplete="off"
                placeholder="Areia fina, areia grossa, pó de pedra…"
                onChange={(event) => onField({ aggregateType: event.target.value })}
              />
              <datalist id="cal-aggregate-options">
                {CALIBRATION_AGGREGATE_OPTIONS.map((option) => (
                  <option key={option} value={option} />
                ))}
              </datalist>
            </div>
          )}
          <div className="space-y-1.5">
            <Label htmlFor="cal-method">Método de calibração</Label>
            <Select
              value={draft.calibrationMethod ?? ''}
              onValueChange={(value) => onField({ calibrationMethod: value })}
            >
              <SelectTrigger id="cal-method">
                <SelectValue placeholder="Selecione" />
              </SelectTrigger>
              <SelectContent>
                {CALIBRATION_METHOD_OPTIONS.map((option) => (
                  <SelectItem key={option} value={option}>
                    {option}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="cal-company">Empresa</Label>
            <Input
              id="cal-company"
              value={draft.companyName}
              autoComplete="off"
              onChange={(event) => onField({ companyName: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cal-unit">Unidade</Label>
            <Input
              id="cal-unit"
              value={draft.unitName}
              autoComplete="off"
              onChange={(event) => onField({ unitName: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cal-technician">Técnico</Label>
            <Input
              id="cal-technician"
              value={draft.technicianName}
              autoComplete="off"
              onChange={(event) => onField({ technicianName: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>Período</Label>
            <p className="text-sm text-muted-foreground">
              {formatCalibrationDate(draft.periodStart) || '—'} a{' '}
              {formatCalibrationDate(draft.periodEnd) || '—'}
            </p>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cal-equipment">Equipamentos utilizados</Label>
            <Input
              id="cal-equipment"
              value={draft.equipmentUsed ?? ''}
              autoComplete="off"
              onChange={(event) => onField({ equipmentUsed: event.target.value })}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="cal-reference">Equipamento referência</Label>
            <Input
              id="cal-reference"
              value={draft.referenceEquipment ?? ''}
              autoComplete="off"
              placeholder="Bancada, Dickey-John GAC2100…"
              onChange={(event) => onField({ referenceEquipment: event.target.value })}
            />
          </div>
        </div>
      </div>

      <div className="mt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Conclusões
        </p>
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <NaNumberField
            id="cal-samples"
            label="Número de amostras"
            field={draft.samples}
            onChange={(next) => onField({ samples: next })}
          />
          <div className="grid grid-cols-2 gap-3">
            <NaNumberField
              id="cal-humidity-min"
              label="Faixa de umidade (mín %)"
              field={draft.humidityMin}
              onChange={(next) => onField({ humidityMin: next })}
            />
            <NaNumberField
              id="cal-humidity-max"
              label="máx %"
              field={draft.humidityMax}
              onChange={(next) => onField({ humidityMax: next })}
            />
          </div>
          <NaNumberField
            id="cal-std"
            label="Desvio padrão"
            field={draft.stdDeviation}
            onChange={(next) => onField({ stdDeviation: next })}
          />
          <NaNumberField
            id="cal-uncertainty"
            label="Incerteza"
            field={draft.uncertainty}
            onChange={(next) => onField({ uncertainty: next })}
          />
          <NaNumberField
            id="cal-gain"
            label="Parâmetro G (ganho)"
            field={draft.gain}
            onChange={(next) => onField({ gain: next })}
          />
          <NaNumberField
            id="cal-offset"
            label="Parâmetro O (offset)"
            field={draft.offset}
            onChange={(next) => onField({ offset: next })}
          />
          <NaNumberField
            id="cal-ct"
            label="Parâmetro CT (fator temp.)"
            field={draft.tempFactor}
            onChange={(next) => onField({ tempFactor: next })}
          />
          <NaTextField
            id="cal-warranty"
            label="Garantia de calibração"
            field={draft.warranty}
            placeholder="Ex.: Safra"
            onChange={(next) => onField({ warranty: next })}
          />
        </div>
        <div className="mt-3">
          <NaTextField
            id="cal-observations"
            label="Observações"
            field={draft.observations}
            multiline
            onChange={(next) => onField({ observations: next })}
          />
        </div>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Button type="button" disabled={busy} onClick={onConfirm}>
          {busy ? (
            <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Check className="mr-1.5 size-4" aria-hidden="true" />
          )}
          Confirmar laudo
        </Button>
        <Button type="button" variant="outline" disabled={busy} onClick={onSaveDraft}>
          Salvar rascunho
        </Button>
        <Button type="button" variant="ghost" onClick={onDiscard}>
          Descartar
        </Button>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/* Seção principal                                                     */
/* ------------------------------------------------------------------ */

export function CalibrationReportsSection({
  order,
  canEdit,
  canReturn,
  onOrderChanged,
}: {
  order: ServiceOrder
  canEdit: boolean
  canReturn: boolean
  onOrderChanged: () => void
}) {
  const { toast } = useToast()
  const reports = order.calibrationReports ?? []
  const [draft, setDraft] = useState<CalibrationReportInput | null>(null)
  const [busy, setBusy] = useState(false)
  const [returnFor, setReturnFor] = useState<string | null>(null)
  const [returnReason, setReturnReason] = useState('')
  const [returnBusy, setReturnBusy] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const missing = missingCalibrationReportLabels(order)

  function patchDraft(patch: Partial<CalibrationReportInput>) {
    setDraft((current) => (current ? { ...current, ...patch } : current))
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

  async function handleFile(file: File) {
    if (!draft) return
    await runAction(async () => {
      const next = await calibrationReportService.draftFromFile(order.id, draft.sensorId, file)
      setDraft(next)
      toast({ title: 'PDF lido — confira os campos antes de confirmar.' })
    }, 'Não foi possível ler o PDF do laudo.')
  }

  async function handleConfirm() {
    if (!draft) return
    await runAction(async () => {
      await calibrationReportService.confirm(order.id, draft)
      toast({ title: 'Laudo confirmado e entregável anexado no quadro.' })
      setDraft(null)
      onOrderChanged()
    }, 'Não foi possível confirmar o laudo.')
  }

  async function handleSaveDraft() {
    if (!draft) return
    await runAction(async () => {
      await calibrationReportService.saveDraft(order.id, draft)
      toast({ title: 'Rascunho do laudo salvo.' })
      setDraft(null)
      onOrderChanged()
    }, 'Não foi possível salvar o rascunho do laudo.')
  }

  async function handleReturn(recordId: string) {
    const reason = returnReason.trim()
    if (!reason) return
    setReturnBusy(true)
    try {
      await calibrationReportService.returnReport(order.id, recordId, reason)
      toast({ title: 'Laudo devolvido para correção.' })
      setReturnFor(null)
      setReturnReason('')
      onOrderChanged()
    } catch (error) {
      toast({
        title:
          error instanceof PermissionDeniedError || error instanceof ValidationError
            ? error.message
            : 'Não foi possível devolver o laudo.',
        variant: 'destructive',
      })
    } finally {
      setReturnBusy(false)
    }
  }

  return (
    <div className="space-y-3">
      {/* Alerta: laudos faltantes de sensores marcados para calibração. */}
      {missing.length > 0 && (
        <div
          role="alert"
          className="rounded-lg border border-[#E0A100]/40 bg-[#E0A100]/10 px-3 py-2 text-sm text-[#7A5800]"
        >
          <p className="font-semibold">
            <AlertTriangle className="mr-1 inline size-4 align-[-3px]" aria-hidden="true" />
            Falta laudo de calibração para:
          </p>
          <ul className="mt-1 list-inside list-disc" role="list">
            {missing.map((label) => (
              <li key={label}>{label.replace('Laudo de calibração — ', '')}</li>
            ))}
          </ul>
        </div>
      )}

      {/* Painel de revisão do laudo em anexo. */}
      {draft ? (
        <ReviewPanel
          order={order}
          draft={draft}
          busy={busy}
          onField={patchDraft}
          onConfirm={() => void handleConfirm()}
          onSaveDraft={() => void handleSaveDraft()}
          onDiscard={() => setDraft(null)}
        />
      ) : (
        <>
          {/* Um bloco por sensor calibrado (ponto do quadro de Entregáveis). */}
          {missing.length === 0 && reports.length === 0 && (
            <p className="text-sm text-muted-foreground">
              Nenhum laudo de calibração anexado ainda.
            </p>
          )}
          {reports.map((report) => (
            <ReportCard
              key={report.id}
              report={report}
              canReturn={canReturn}
              returnOpen={returnFor === report.id}
              returnReason={returnReason}
              returnBusy={returnBusy}
              onReturnOpen={(open) => {
                setReturnFor(open ? report.id : null)
                setReturnReason('')
              }}
              onReturnReasonChange={setReturnReason}
              onReturnConfirm={() => void handleReturn(report.id)}
            />
          ))}

          {canEdit && !draft && missing.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              <Select
                value=""
                onValueChange={(sensorId) => {
                  const sensor = missingCalibrationReportLabels(order)
                  void 0
                  const sensorId0 = sensorId
                  void sensorId0
                  // Abre o rascunho para o sensor escolhido.
                  setDraft({
                    sensorId,
                    title: '',
                    point: '',
                    product: order.product?.trim() ?? '',
                    probeKind: 'sonda',
                    companyName: order.clientName ?? '',
                    unitName: order.plantName ?? '',
                    technicianName: '',
                    samples: { na: true, value: '' as never },
                    humidityMin: { na: true, value: '' as never },
                    humidityMax: { na: true, value: '' as never },
                    stdDeviation: { na: true, value: '' as never },
                    uncertainty: { na: true, value: '' as never },
                    gain: { na: true, value: '' as never },
                    offset: { na: true, value: '' as never },
                    tempFactor: { na: true, value: '' as never },
                    warranty: { na: true, value: '' },
                    observations: { na: true, value: '' },
                  })
                  void sensorIdUsed(sensorId, order)
                }}
              >
                <SelectTrigger className="w-full sm:w-80">
                  <SelectValue placeholder="Anexar laudo para…" />
                </SelectTrigger>
                <SelectContent>
                  {missing.map((label) => (
                    <SelectItem key={label} value={label}>
                      {label.replace('Laudo de calibração — ', '')}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <input
                ref={fileInputRef}
                type="file"
                accept="application/pdf"
                className="hidden"
                aria-label="Anexar PDF do laudo de calibração"
                onChange={(event) => {
                  const file = event.target.files?.[0]
                  event.target.value = ''
                  if (file && draft) void handleFile(file)
                }}
              />
            </div>
          )}
        </>
      )}
    </div>
  )
}

/** Resolve o id real do sensor a partir do value do Select (label→id). */
function sensorIdUsed(label: string, order: ServiceOrder): string {
  // O Select usa o label como value; o serviço resolve pelo label.
  return label
}
