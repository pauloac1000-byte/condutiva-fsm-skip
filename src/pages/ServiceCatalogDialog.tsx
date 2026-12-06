import { useEffect, useMemo, useState } from 'react'
import { ArrowDown, ArrowUp, Loader2, Plus, Trash2, ClipboardList, Package } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Badge } from '@/components/ui/badge'
import { ASSET_TYPE_OPTIONS } from '@/services/assetService'
import { assetTypeLabel } from './AssetShared'
import {
  OBLIGATORY_DELIVERABLES,
  REPORT_ACTIVITY_TYPES,
  serviceCatalogService,
  type ProfileRole,
  type ReportActivityType,
  type ServiceCatalogInput,
  type ServiceCatalogItem,
  type ServiceCatalogStep,
} from '@/services/serviceCatalogService'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'

const PROFILE_OPTIONS: { value: ProfileRole; label: string }[] = [
  { value: 'tecnico', label: 'Técnico' },
  { value: 'parceiro', label: 'Parceiro Externo' },
]

interface StepDraft {
  key: string
  text: string
  requirePhoto: boolean
  requireMeasurement: boolean
}

/** Rascunho do formulário: passos com chave de reordenação na UI. */
type CatalogFormDraft = Omit<ServiceCatalogInput, 'steps'> & { steps: StepDraft[] }

function emptyInput(): CatalogFormDraft {
  return {
    name: '',
    description: '',
    defaultDurationHours: 2,
    requiredSkill: ASSET_TYPE_OPTIONS[0],
    typicalParts: [''],
    steps: [
      { key: `step-${Date.now()}-0`, text: '', requirePhoto: false, requireMeasurement: false },
    ],
    reportActivityTypes: [],
    assignedProfiles: ['tecnico', 'parceiro'],
  }
}

function fromItem(item: ServiceCatalogItem): CatalogFormDraft {
  return {
    name: item.name,
    description: item.description,
    defaultDurationHours: item.defaultDurationHours,
    requiredSkill: item.requiredSkill,
    typicalParts: item.typicalParts.length > 0 ? [...item.typicalParts] : [''],
    steps: item.steps.map((step, index) => ({
      key: step.id || `step-${Date.now()}-${index}`,
      text: step.text,
      requirePhoto: step.requirePhoto,
      requireMeasurement: step.requireMeasurement,
    })),
    reportActivityTypes: [...item.reportActivityTypes],
    assignedProfiles: [...(item.assignedProfiles ?? [])],
  }
}

interface ServiceCatalogDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  item?: ServiceCatalogItem
  onSaved: () => void | Promise<void>
  /** Somente leitura: perfis sem permissão de edição consultam o tipo. */
  readOnly?: boolean
}

/**
 * Diálogo de detalhe/edição de um tipo de serviço (e criação de novo).
 * Editor de checklist com reordenar, remover e marcar foto/medição por passo.
 */
export function ServiceCatalogDialog({
  open,
  onOpenChange,
  item,
  onSaved,
  readOnly = false,
}: ServiceCatalogDialogProps) {
  const isEdit = Boolean(item)
  const editable = !readOnly
  const [form, setForm] = useState<CatalogFormDraft>(() => (item ? fromItem(item) : emptyInput()))
  const [saving, setSaving] = useState(false)
  const [fieldError, setFieldError] = useState('')
  const { toast } = useToast()

  useEffect(() => {
    if (open) {
      setForm(item ? fromItem(item) : emptyInput())
      setFieldError('')
    }
  }, [open, item])

  const isCalibration = useMemo(
    () =>
      form.name
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase()
        .includes('calibracao'),
    [form.name],
  )

  const deliverables = useMemo(() => {
    const base: string[] = [...OBLIGATORY_DELIVERABLES]
    if (isCalibration) base.push('Laudo de calibração')
    return base
  }, [isCalibration])

  function patch(partial: Partial<CatalogFormDraft>) {
    setForm((current) => ({ ...current, ...partial }))
  }

  function patchStep(key: string, partial: Partial<StepDraft>) {
    setForm((current) => ({
      ...current,
      steps: current.steps.map((step) => (step.key === key ? { ...step, ...partial } : step)),
    }))
  }

  function moveStep(index: number, direction: -1 | 1) {
    setForm((current) => {
      const steps = [...current.steps]
      const target = index + direction
      if (target < 0 || target >= steps.length) return current
      ;[steps[index], steps[target]] = [steps[target], steps[index]]
      return { ...current, steps }
    })
  }

  async function handleSave() {
    setSaving(true)
    setFieldError('')
    try {
      const payload: ServiceCatalogInput = {
        ...form,
        typicalParts: form.typicalParts.map((part) => part.trim()).filter(Boolean),
        steps: form.steps.map((step, index) => ({
          id: step.key || `step-${Date.now()}-${index}`,
          text: step.text.trim(),
          requirePhoto: step.requirePhoto,
          requireMeasurement: step.requireMeasurement,
        })),
      }
      if (isEdit && item) {
        await serviceCatalogService.update(item.id, payload)
        toast({ title: 'Tipo de serviço atualizado.' })
      } else {
        await serviceCatalogService.create(payload)
        toast({ title: 'Tipo de serviço criado e disponível no catálogo.' })
      }
      await onSaved()
      onOpenChange(false)
    } catch (error) {
      setFieldError(error instanceof Error ? error.message : 'Erro inesperado ao salvar.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-3xl">
        <DialogHeader>
          <DialogTitle>
            {isEdit ? 'Detalhes do tipo de serviço' : 'Novo tipo de serviço'}
          </DialogTitle>
          <DialogDescription>
            {isEdit
              ? 'Confira e ajuste a duração, habilidade, peças e o checklist de execução.'
              : 'Defina o escopo, a duração, a habilidade exigida e o checklist do novo tipo.'}
          </DialogDescription>
        </DialogHeader>

        <div className="grid gap-4">
          <div className="grid gap-1.5">
            <Label htmlFor="svc-name">Nome do tipo de serviço</Label>
            <Input
              id="svc-name"
              value={form.name}
              onChange={(event) => patch({ name: event.target.value })}
              placeholder="Ex.: Calibração"
              disabled={!editable}
            />
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="svc-description">Descrição curta</Label>
            <Textarea
              id="svc-description"
              value={form.description}
              onChange={(event) => patch({ description: event.target.value })}
              placeholder="Escopo do serviço em uma ou duas frases"
              rows={2}
              disabled={!editable}
            />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="svc-duration">Duração padrão (horas)</Label>
              <Input
                id="svc-duration"
                type="number"
                inputMode="decimal"
                min={0.5}
                max={24}
                step={0.5}
                value={form.defaultDurationHours}
                onChange={(event) =>
                  patch({ defaultDurationHours: Number(event.target.value) || 0 })
                }
                disabled={!editable}
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="svc-skill">Habilidade exigida</Label>
              <Select
                value={form.requiredSkill}
                onValueChange={(value) =>
                  patch({ requiredSkill: value as typeof form.requiredSkill })
                }
                disabled={!editable}
              >
                <SelectTrigger id="svc-skill">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ASSET_TYPE_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {assetTypeLabel[option]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          {/* Peças típicas */}
          <fieldset className="rounded-lg border p-3">
            <legend className="flex items-center gap-1.5 px-1 text-sm font-medium text-foreground">
              <Package className="size-4" aria-hidden="true" /> Peças típicas
            </legend>
            <div className="grid gap-2">
              {form.typicalParts.map((part, index) => (
                <div key={`part-${index}`} className="flex items-center gap-2">
                  <Input
                    value={part}
                    onChange={(event) =>
                      patch({
                        typicalParts: form.typicalParts.map((entry, entryIndex) =>
                          entryIndex === index ? event.target.value : entry,
                        ),
                      })
                    }
                    placeholder={`Peça ${index + 1}`}
                    aria-label={`Peça típica ${index + 1}`}
                    disabled={!editable}
                  />
                  {editable && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={`Remover peça ${index + 1}`}
                      onClick={() =>
                        patch({
                          typicalParts: form.typicalParts.filter((_, i) => i !== index),
                        })
                      }
                    >
                      <Trash2 className="size-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              ))}
              {editable && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-fit"
                  onClick={() =>
                    patch({
                      typicalParts: [...form.typicalParts, ''],
                    })
                  }
                >
                  <Plus className="mr-1 size-4" aria-hidden="true" /> Adicionar peça
                </Button>
              )}
            </div>
          </fieldset>

          {/* Checklist */}
          <fieldset className="rounded-lg border p-3">
            <legend className="flex items-center gap-1.5 px-1 text-sm font-medium text-foreground">
              <ClipboardList className="size-4" aria-hidden="true" /> Checklist de execução
            </legend>
            <div className="grid gap-2">
              {form.steps.map((step, index) => (
                <div key={step.key} className="rounded-md border bg-background/50 p-3">
                  <div className="flex items-start gap-2">
                    <span className="mt-2 text-xs font-semibold text-muted-foreground">
                      {index + 1}.
                    </span>
                    <Input
                      value={step.text}
                      onChange={(event) => patchStep(step.key, { text: event.target.value })}
                      placeholder={`Passo ${index + 1} do checklist`}
                      aria-label={`Texto do passo ${index + 1}`}
                      disabled={!editable}
                    />
                    {editable && (
                      <div className="flex shrink-0 items-center">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Mover passo ${index + 1} para cima`}
                          disabled={index === 0}
                          onClick={() => moveStep(index, -1)}
                        >
                          <ArrowUp className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Mover passo ${index + 1} para baixo`}
                          disabled={index === form.steps.length - 1}
                          onClick={() => moveStep(index, 1)}
                        >
                          <ArrowDown className="size-4" aria-hidden="true" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`Remover passo ${index + 1}`}
                          onClick={() =>
                            setForm((current) => ({
                              ...current,
                              steps: current.steps.filter((entry) => entry.key !== step.key),
                            }))
                          }
                        >
                          <Trash2 className="size-4" aria-hidden="true" />
                        </Button>
                      </div>
                    )}
                  </div>
                  <div className="mt-2 flex flex-wrap gap-4 pl-6">
                    <span className="flex items-center gap-2 text-sm">
                      <Switch
                        checked={step.requirePhoto}
                        onCheckedChange={(checked) =>
                          patchStep(step.key, { requirePhoto: checked })
                        }
                        aria-label={`Passo ${index + 1} exige foto`}
                        disabled={!editable}
                      />
                      Exige foto
                    </span>
                    <span className="flex items-center gap-2 text-sm">
                      <Switch
                        checked={step.requireMeasurement}
                        onCheckedChange={(checked) =>
                          patchStep(step.key, { requireMeasurement: checked })
                        }
                        aria-label={`Passo ${index + 1} exige medição`}
                        disabled={!editable}
                      />
                      Exige medição
                    </span>
                  </div>
                </div>
              ))}
              {editable && (
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="w-fit"
                  onClick={() =>
                    setForm((current) => ({
                      ...current,
                      steps: [
                        ...current.steps,
                        {
                          key: `step-${Date.now()}-${current.steps.length}`,
                          text: '',
                          requirePhoto: false,
                          requireMeasurement: false,
                        },
                      ],
                    }))
                  }
                >
                  <Plus className="mr-1 size-4" aria-hidden="true" /> Adicionar passo
                </Button>
              )}
            </div>
          </fieldset>

          {/* Entregáveis obrigatórios */}
          <div className="rounded-lg border p-3">
            <p className="text-sm font-medium text-foreground">Entregáveis obrigatórios</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {deliverables.map((deliverable) => (
                <Badge key={deliverable} variant="secondary">
                  {deliverable}
                </Badge>
              ))}
            </div>
            {isCalibration && (
              <p className="mt-2 text-xs text-muted-foreground">
                Tipo de calibração: inclui “Laudo de calibração” (um laudo por sensor calibrado).
              </p>
            )}
          </div>

          {/* Atividades do relatório de serviço */}
          <div className="rounded-lg border p-3">
            <p className="text-sm font-medium text-foreground">
              Atividades do relatório de serviço
            </p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Marque quais tipos de atividade este serviço aceita no relatório.
            </p>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {REPORT_ACTIVITY_TYPES.map((activity) => {
                const checked = form.reportActivityTypes.includes(activity)
                return (
                  <label key={activity} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-[#4D7C0F]"
                      checked={checked}
                      disabled={!editable}
                      onChange={(event) =>
                        patch({
                          reportActivityTypes: event.target.checked
                            ? [...form.reportActivityTypes, activity]
                            : (form.reportActivityTypes.filter(
                                (a) => a !== activity,
                              ) as ReportActivityType[]),
                        })
                      }
                    />
                    {activity}
                  </label>
                )
              })}
            </div>
          </div>

          {/* Perfis designados */}
          <div className="rounded-lg border p-3">
            <p className="text-sm font-medium text-foreground">Quem executa em campo</p>
            <p className="mt-0.5 text-xs text-muted-foreground">
              Técnicos e parceiros só enxergam o checklist dos tipos designados a eles.
            </p>
            <div className="mt-2 flex flex-wrap gap-4">
              {PROFILE_OPTIONS.map((option) => {
                const checked = form.assignedProfiles.includes(option.value)
                return (
                  <label key={option.value} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      className="size-4 accent-[#4D7C0F]"
                      checked={checked}
                      disabled={!editable}
                      onChange={(event) =>
                        patch({
                          assignedProfiles: event.target.checked
                            ? [...form.assignedProfiles, option.value]
                            : form.assignedProfiles.filter((p) => p !== option.value),
                        })
                      }
                    />
                    {option.label}
                  </label>
                )
              })}
            </div>
          </div>

          {fieldError && (
            <p role="alert" className="text-sm text-destructive">
              {fieldError}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Cancelar
          </Button>
          {editable && (
            <Button type="button" onClick={() => void handleSave()} disabled={saving}>
              {saving && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />}
              {isEdit ? 'Salvar alterações' : 'Criar tipo de serviço'}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/** Selo "Consultar" para técnico/parceiro (somente leitura). */
export function ReadOnlyHint({ className }: { className?: string }) {
  return (
    <span className={cn('text-xs text-muted-foreground', className)}>
      Seu perfil consulta o catálogo, sem editar.
    </span>
  )
}
