/**
 * Passo do checklist de execução (painel de execução offline).
 *
 * Um passo só pode ser concluído quando a evidência exigida pelo tipo de
 * serviço está anexada: foto (com data/hora de captura) e/ou valor de medição.
 * A marcação é bloqueada e o aviso diz exatamente o que falta.
 */
import { CheckCircle2, Loader2, Paperclip, Ruler } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { ServiceCatalogStep } from '@/data/exampleData'

/** Foto anexada a um passo (ou antes/depois da OS), com o momento da captura. */
export interface StepPhoto {
  name: string
  savedAt: string
}

interface ExecutionStepItemProps {
  step: ServiceCatalogStep
  index: number
  measurement: string
  photo?: StepPhoto
  completed: boolean
  saving: boolean
  onMeasurementChange: (value: string) => void
  onPhotoSelect: (file: File) => void
  onComplete: () => void
}

function formatStamp(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

export function ExecutionStepItem({
  step,
  index,
  measurement,
  photo,
  completed,
  saving,
  onMeasurementChange,
  onPhotoSelect,
  onComplete,
}: ExecutionStepItemProps) {
  const missing: string[] = []
  if (step.requirePhoto && !photo) missing.push('foto anexada')
  if (step.requireMeasurement && measurement.trim() === '') missing.push('valor de medição')
  const baseId = `off-step-${step.id}`

  return (
    <li
      className={`space-y-2 rounded-md border p-3 ${completed ? 'border-[#B9D232]/60 bg-[#B9D232]/[0.08]' : ''}`}
    >
      <div className="flex items-start justify-between gap-2">
        <Label htmlFor={baseId} className="text-sm font-normal">
          <span className="mr-1 font-semibold text-[#4D7C0F]">{index + 1}.</span>
          {step.text}
        </Label>
        <div className="flex shrink-0 gap-1">
          {step.requirePhoto && (
            <Badge variant="secondary" className="gap-1 text-xs">
              <Paperclip className="h-3 w-3" aria-hidden /> foto
            </Badge>
          )}
          {step.requireMeasurement && (
            <Badge variant="secondary" className="gap-1 text-xs">
              <Ruler className="h-3 w-3" aria-hidden /> medição
            </Badge>
          )}
          {completed && (
            <Badge variant="outline" className="gap-1 text-xs text-[#4D7C0F]">
              <CheckCircle2 className="h-3 w-3" aria-hidden /> concluído
            </Badge>
          )}
        </div>
      </div>

      {step.requireMeasurement && (
        <div className="space-y-1">
          <Label htmlFor={`${baseId}-medicao`} className="text-xs text-muted-foreground">
            Valor da medição
          </Label>
          <Input
            id={`${baseId}-medicao`}
            inputMode="decimal"
            placeholder="Ex.: 12,4% de umidade"
            value={measurement}
            disabled={completed}
            onChange={(event) => onMeasurementChange(event.target.value)}
          />
        </div>
      )}

      {step.requirePhoto && (
        <div className="space-y-1">
          <StepPhotoField
            id={`${baseId}-foto`}
            label="Foto do passo"
            photo={photo}
            disabled={completed}
            onPhotoSelect={onPhotoSelect}
          />
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant={completed ? 'outline' : 'secondary'}
          disabled={saving || completed || missing.length > 0}
          onClick={onComplete}
        >
          {saving ? (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
          ) : (
            <CheckCircle2 className="h-4 w-4" aria-hidden />
          )}
          {completed ? 'Passo concluído' : 'Concluir passo'}
        </Button>
        {!completed && missing.length > 0 && (
          <p role="status" className="text-xs font-medium text-amber-700">
            Passo bloqueado — falta: {missing.join(' e ')}.
          </p>
        )}
      </div>
    </li>
  )
}

/** Botão de anexo de foto com o nome do arquivo e a data/hora da captura. */
export function StepPhotoField({
  id,
  label,
  photo,
  disabled,
  onPhotoSelect,
}: {
  id: string
  label: string
  photo?: StepPhoto
  disabled?: boolean
  onPhotoSelect: (file: File) => void
}) {
  return (
    <div className="space-y-1">
      <input
        id={id}
        type="file"
        accept="image/*"
        className="sr-only"
        disabled={disabled}
        onChange={(event) => {
          const file = event.target.files?.[0]
          event.target.value = ''
          if (!file) return
          onPhotoSelect(file)
        }}
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => document.getElementById(id)?.click()}
        >
          <Paperclip className="h-4 w-4" aria-hidden />
          {photo ? 'Trocar foto' : 'Anexar foto'}
        </Button>
        {photo ? (
          <span className="text-xs text-muted-foreground">
            {photo.name} — capturada em {formatStamp(photo.savedAt)}
          </span>
        ) : (
          <span className="text-xs text-muted-foreground">{label} obrigatória</span>
        )}
      </div>
    </div>
  )
}
