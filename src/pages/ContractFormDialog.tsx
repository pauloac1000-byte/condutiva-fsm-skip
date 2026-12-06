import { useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { FieldError } from './ClientForms'
import { clientService } from '@/services/clientService'
import {
  ContractValidationError,
  SLA_PRIORITIES,
  contractService,
  type ContractInput,
  type ContractView,
} from '@/services/contractService'

interface SlaDraft {
  firstResponseHours: string
  resolutionHours: string
}

interface FormState {
  clientId: string
  plantIds: string[]
  startsAt: string
  endsAt: string
  monthlyValue: string
  preventiveVisitsPerYear: string
  sla: Record<string, SlaDraft>
}

const DEFAULT_SLA: Record<string, SlaDraft> = {
  Crítica: { firstResponseHours: '2', resolutionHours: '8' },
  Alta: { firstResponseHours: '4', resolutionHours: '16' },
  Média: { firstResponseHours: '8', resolutionHours: '40' },
  Baixa: { firstResponseHours: '24', resolutionHours: '80' },
}

const EMPTY_FORM: FormState = {
  clientId: '',
  plantIds: [],
  startsAt: '',
  endsAt: '',
  monthlyValue: '',
  preventiveVisitsPerYear: '',
  sla: DEFAULT_SLA,
}

interface ContractFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Contrato em edição; indefinido = novo contrato. */
  contract?: ContractView
  readOnly?: boolean
  onSaved: () => void
}

/**
 * Diálogo de criação/edição de contrato de serviço: cliente, plantas cobertas
 * (multi-seleção), vigência, valor mensal, visitas preventivas e SLA por prioridade.
 */
export function ContractFormDialog({
  open,
  onOpenChange,
  contract,
  readOnly = false,
  onSaved,
}: ContractFormDialogProps) {
  const [form, setForm] = useState<FormState>(EMPTY_FORM)
  const [clients, setClients] = useState<Array<{ id: string; name: string }>>([])
  const [plants, setPlants] = useState<Array<{ id: string; name: string }>>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const editing = Boolean(contract)

  useEffect(() => {
    if (!open) return
    setErrors({})
    setFormError('')
    if (contract) {
      setForm({
        clientId: contract.clientId,
        plantIds: [...contract.plantIds],
        startsAt: contract.startsAt,
        endsAt: contract.endsAt,
        monthlyValue: String(contract.monthlyValue),
        preventiveVisitsPerYear: String(contract.preventiveVisitsPerYear),
        sla: Object.fromEntries(
          SLA_PRIORITIES.map((priority) => {
            const entry = contract.sla.find((item) => item.priority === priority)
            return [
              priority,
              {
                firstResponseHours: String(entry?.firstResponseHours ?? ''),
                resolutionHours: String(entry?.resolutionHours ?? ''),
              },
            ]
          }),
        ),
      })
    } else {
      setForm(EMPTY_FORM)
    }
    void (async () => {
      const list = await clientService.listAsync()
      setClients(list.map((client) => ({ id: client.id, name: client.name })))
    })()
  }, [open, contract])

  // Plantas do cliente escolhido (clientService.plantsByClient).
  useEffect(() => {
    if (!open || !form.clientId) {
      setPlants([])
      return
    }
    const list = clientService.plantsByClient(form.clientId)
    setPlants(list.map((plant) => ({ id: plant.id, name: plant.name })))
  }, [open, form.clientId])

  function setField<K extends keyof FormState>(field: K, value: FormState[K]) {
    setForm((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => {
      if (!prev[field as string]) return prev
      const next = { ...prev }
      delete next[field as string]
      return next
    })
  }

  function setSlaField(priority: string, field: keyof SlaDraft, value: string) {
    setForm((prev) => ({
      ...prev,
      sla: { ...prev.sla, [priority]: { ...prev.sla[priority], [field]: value } },
    }))
    setErrors((prev) => {
      if (!prev[`sla-${priority}`]) return prev
      const next = { ...prev }
      delete next[`sla-${priority}`]
      return next
    })
  }

  function togglePlant(plantId: string, checked: boolean) {
    setForm((prev) => ({
      ...prev,
      plantIds: checked
        ? [...prev.plantIds, plantId]
        : prev.plantIds.filter((id) => id !== plantId),
    }))
    setErrors((prev) => {
      if (!prev.plantIds) return prev
      const next = { ...prev }
      delete next.plantIds
      return next
    })
  }

  const selectedPlantNames = useMemo(
    () =>
      form.plantIds
        .map((id) => plants.find((plant) => plant.id === id)?.name)
        .filter((name): name is string => Boolean(name)),
    [form.plantIds, plants],
  )

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (readOnly) return
    setFormError('')

    const found: Record<string, string> = {}
    if (!form.clientId) found.clientId = 'Selecione o cliente do contrato.'
    if (form.plantIds.length === 0) found.plantIds = 'Marque ao menos uma planta coberta.'
    if (!form.startsAt || !form.endsAt) found.vigencia = 'Informe as datas de vigência.'
    else if (form.endsAt <= form.startsAt)
      found.vigencia = 'A vigência final deve ser posterior à inicial.'
    if (!form.monthlyValue.trim() || Number(form.monthlyValue) <= 0)
      found.monthlyValue = 'Informe um valor mensal positivo.'
    if (
      !form.preventiveVisitsPerYear.trim() ||
      !Number.isInteger(Number(form.preventiveVisitsPerYear)) ||
      Number(form.preventiveVisitsPerYear) < 0
    )
      found.preventiveVisitsPerYear = 'Informe o número de visitas preventivas por ano.'
    for (const priority of SLA_PRIORITIES) {
      const draft = form.sla[priority]
      const first = Number(draft?.firstResponseHours)
      const resolution = Number(draft?.resolutionHours)
      if (
        !Number.isFinite(first) ||
        first <= 0 ||
        !Number.isFinite(resolution) ||
        resolution <= 0
      ) {
        found[`sla-${priority}`] = 'Preencha primeira resposta e solução em horas úteis.'
      } else if (resolution < first) {
        found[`sla-${priority}`] = 'A solução não pode ser mais rápida que a primeira resposta.'
      }
    }
    setErrors(found)
    if (Object.keys(found).length > 0) {
      setFormError('Revise os campos destacados antes de salvar.')
      return
    }

    const input: ContractInput = {
      clientId: form.clientId,
      plantIds: form.plantIds,
      startsAt: form.startsAt,
      endsAt: form.endsAt,
      monthlyValue: Number(form.monthlyValue),
      preventiveVisitsPerYear: Number(form.preventiveVisitsPerYear),
      sla: SLA_PRIORITIES.map((priority) => ({
        priority,
        firstResponseHours: Number(form.sla[priority]?.firstResponseHours),
        resolutionHours: Number(form.sla[priority]?.resolutionHours),
      })),
    }

    setSaving(true)
    try {
      if (contract) {
        await contractService.update(contract.id, input)
      } else {
        await contractService.create(input)
      }
      onOpenChange(false)
      onSaved()
    } catch (error) {
      if (error instanceof ContractValidationError || error instanceof Error) {
        setFormError(error.message)
      } else {
        setFormError('Não foi possível salvar o contrato. Tente novamente.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>
            {readOnly ? 'Detalhes do contrato' : editing ? 'Editar contrato' : 'Novo contrato'}
          </DialogTitle>
          <DialogDescription>
            Contrato de serviço com plantas cobertas, vigência, valor mensal e SLA por prioridade em
            horas úteis.
          </DialogDescription>
        </DialogHeader>

        {readOnly ? (
          <div className="grid gap-4 text-sm">
            <div className="grid gap-1">
              <span className="font-medium text-muted-foreground">Cliente</span>
              <span>{contract?.clientName}</span>
            </div>
            <div className="grid gap-1">
              <span className="font-medium text-muted-foreground">Plantas cobertas</span>
              <span>{contract?.plantNames.join(', ') || '—'}</span>
            </div>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1">
                <span className="font-medium text-muted-foreground">Vigência</span>
                <span>
                  {contract?.startsAt.split('-').reverse().join('/')} a{' '}
                  {contract?.endsAt.split('-').reverse().join('/')}
                </span>
              </div>
              <div className="grid gap-1">
                <span className="font-medium text-muted-foreground">Valor mensal</span>
                <span>
                  {new Intl.NumberFormat('pt-BR', {
                    style: 'currency',
                    currency: 'BRL',
                  }).format(contract?.monthlyValue ?? 0)}
                </span>
              </div>
              <div className="grid gap-1">
                <span className="font-medium text-muted-foreground">Visitas preventivas/ano</span>
                <span>{contract?.preventiveVisitsPerYear}</span>
              </div>
            </div>
            <div className="grid gap-2">
              <span className="font-medium text-muted-foreground">SLA por prioridade</span>
              <ul className="grid gap-1">
                {(contract?.sla ?? []).map((entry) => (
                  <li key={entry.priority} className="rounded-lg border border-border px-3 py-2">
                    <strong className="font-semibold">{entry.priority}:</strong> resposta em{' '}
                    {entry.firstResponseHours}h úteis · solução em {entry.resolutionHours}h úteis
                  </li>
                ))}
              </ul>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
            <div className="grid gap-1.5">
              <Label htmlFor="contract-client">Cliente *</Label>
              <Select
                value={form.clientId}
                onValueChange={(value) => {
                  setField('clientId', value)
                  setForm((prev) => ({ ...prev, plantIds: [] }))
                }}
                disabled={saving}
              >
                <SelectTrigger id="contract-client" aria-invalid={Boolean(errors.clientId)}>
                  <SelectValue placeholder="Selecione o cliente" />
                </SelectTrigger>
                <SelectContent>
                  {clients.map((client) => (
                    <SelectItem key={client.id} value={client.id}>
                      {client.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldError message={errors.clientId} />
            </div>

            <fieldset className="grid gap-2">
              <legend className="text-sm font-medium text-foreground">
                Plantas cobertas *{' '}
                <span className="font-normal text-muted-foreground">(multi-seleção)</span>
              </legend>
              {plants.length === 0 ? (
                <p className="rounded-lg border border-dashed border-border bg-muted/35 px-3 py-3 text-sm text-muted-foreground">
                  Selecione um cliente para listar as plantas dele.
                </p>
              ) : (
                <div className="grid gap-2 rounded-lg border border-border p-3">
                  {plants.map((plant) => {
                    const checked = form.plantIds.includes(plant.id)
                    return (
                      <div key={plant.id} className="flex items-center gap-2">
                        <Checkbox
                          id={`contract-plant-${plant.id}`}
                          checked={checked}
                          onCheckedChange={(value) => togglePlant(plant.id, value === true)}
                          disabled={saving}
                        />
                        <Label
                          htmlFor={`contract-plant-${plant.id}`}
                          className="cursor-pointer font-normal"
                        >
                          {plant.name}
                        </Label>
                      </div>
                    )
                  })}
                </div>
              )}
              {selectedPlantNames.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  Selecionadas: {selectedPlantNames.join(', ')}
                </p>
              )}
              <FieldError message={errors.plantIds} />
            </fieldset>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="contract-start">Início da vigência *</Label>
                <Input
                  id="contract-start"
                  type="date"
                  value={form.startsAt}
                  onChange={(event) => setField('startsAt', event.target.value)}
                  aria-invalid={Boolean(errors.vigencia)}
                />
                <FieldError message={errors.vigencia} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="contract-end">Fim da vigência *</Label>
                <Input
                  id="contract-end"
                  type="date"
                  value={form.endsAt}
                  onChange={(event) => setField('endsAt', event.target.value)}
                  aria-invalid={Boolean(errors.vigencia)}
                />
              </div>
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="contract-value">Valor mensal (R$) *</Label>
                <Input
                  id="contract-value"
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={form.monthlyValue}
                  onChange={(event) => setField('monthlyValue', event.target.value)}
                  placeholder="Ex.: 4800"
                  aria-invalid={Boolean(errors.monthlyValue)}
                />
                <FieldError message={errors.monthlyValue} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="contract-visits">Visitas preventivas por ano *</Label>
                <Input
                  id="contract-visits"
                  type="number"
                  min="0"
                  max="52"
                  step="1"
                  inputMode="numeric"
                  value={form.preventiveVisitsPerYear}
                  onChange={(event) => setField('preventiveVisitsPerYear', event.target.value)}
                  placeholder="Ex.: 4"
                  aria-invalid={Boolean(errors.preventiveVisitsPerYear)}
                />
                <FieldError message={errors.preventiveVisitsPerYear} />
              </div>
            </div>

            <fieldset className="grid gap-2">
              <legend className="text-sm font-medium text-foreground">
                SLA por prioridade *{' '}
                <span className="font-normal text-muted-foreground">(horas úteis)</span>
              </legend>
              <div className="grid gap-2">
                {SLA_PRIORITIES.map((priority) => (
                  <div
                    key={priority}
                    className="grid gap-2 rounded-lg border border-border p-3 sm:grid-cols-[minmax(0,6rem)_1fr_1fr] sm:items-center"
                  >
                    <span className="text-sm font-semibold text-foreground">{priority}</span>
                    <div className="grid gap-1">
                      <Label
                        htmlFor={`contract-sla-fr-${priority}`}
                        className="text-xs text-muted-foreground"
                      >
                        Primeira resposta (h úteis)
                      </Label>
                      <Input
                        id={`contract-sla-fr-${priority}`}
                        type="number"
                        min="1"
                        step="1"
                        inputMode="numeric"
                        value={form.sla[priority]?.firstResponseHours ?? ''}
                        onChange={(event) =>
                          setSlaField(priority, 'firstResponseHours', event.target.value)
                        }
                        aria-invalid={Boolean(errors[`sla-${priority}`])}
                      />
                    </div>
                    <div className="grid gap-1">
                      <Label
                        htmlFor={`contract-sla-res-${priority}`}
                        className="text-xs text-muted-foreground"
                      >
                        Solução (h úteis)
                      </Label>
                      <Input
                        id={`contract-sla-res-${priority}`}
                        type="number"
                        min="1"
                        step="1"
                        inputMode="numeric"
                        value={form.sla[priority]?.resolutionHours ?? ''}
                        onChange={(event) =>
                          setSlaField(priority, 'resolutionHours', event.target.value)
                        }
                        aria-invalid={Boolean(errors[`sla-${priority}`])}
                      />
                    </div>
                    <div className="sm:col-span-3">
                      <FieldError message={errors[`sla-${priority}`]} />
                    </div>
                  </div>
                ))}
              </div>
            </fieldset>

            {formError && (
              <p role="alert" className="text-sm text-destructive">
                {formError}
              </p>
            )}

            <DialogFooter>
              <Button
                type="button"
                variant="outline"
                onClick={() => onOpenChange(false)}
                disabled={saving}
              >
                Cancelar
              </Button>
              <Button type="submit" disabled={saving}>
                {saving && <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />}
                {editing ? 'Salvar alterações' : 'Cadastrar contrato'}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
