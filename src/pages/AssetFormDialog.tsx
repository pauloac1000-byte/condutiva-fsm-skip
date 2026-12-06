import { useEffect, useMemo, useState } from 'react'
import { Loader2 } from 'lucide-react'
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
import { Textarea } from '@/components/ui/textarea'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { clientService } from '@/services/clientService'
import { assetService, type AssetInput, type AssetView } from '@/services/assetService'
import { ASSET_TYPE_OPTIONS, type AssetType } from '@/data/exampleData'
import { FieldError } from './ClientForms'

/** Opção do seletor de planta: "Cliente — Planta". */
interface PlantOption {
  plantId: string
  label: string
}

const emptyInput: AssetInput = {
  plantId: '',
  type: 'Sensor de Umidade',
  model: '',
  serialNumber: '',
  installedAt: '',
  warrantyUntil: '',
  programVersion: '',
  installationPoint: '',
  controllerId: '',
  notes: '',
}

interface AssetFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Ativo em edição; indefinido = novo cadastro. */
  asset?: AssetView
  onSaved: (saved: AssetView) => void
}

/** Diálogo de cadastro/edição de ativo Condutiva instalado em cliente/planta. */
export function AssetFormDialog({ open, onOpenChange, asset, onSaved }: AssetFormDialogProps) {
  const [input, setInput] = useState<AssetInput>(emptyInput)
  const [plantOptions, setPlantOptions] = useState<PlantOption[]>([])
  const [controllers, setControllers] = useState<AssetView[]>([])
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)

  const isSensor = input.type === 'Sensor de Umidade'
  const editing = Boolean(asset)

  useEffect(() => {
    if (!open) return
    setErrors({})
    setFormError('')
    if (asset) {
      setInput({
        plantId: asset.plantId,
        type: asset.type,
        model: asset.model,
        serialNumber: asset.serialNumber,
        installedAt: asset.installedAt,
        warrantyUntil: asset.warrantyUntil ?? '',
        programVersion: asset.programVersion ?? '',
        installationPoint: asset.installationPoint ?? '',
        controllerId: asset.controllerId ?? '',
        notes: asset.notes ?? '',
      })
    } else {
      setInput(emptyInput)
    }
  }, [open, asset])

  // Clientes/plantas via clientService (somente leitura).
  useEffect(() => {
    if (!open) return
    let cancelled = false
    void (async () => {
      const [plants, clients] = await Promise.all([
        clientService.listPlants(),
        clientService.listAsync(),
      ])
      if (cancelled) return
      const clientById = new Map(clients.map((c) => [c.id, c]))
      setPlantOptions(
        plants.map((p) => ({
          plantId: p.id,
          label: `${clientById.get(p.clientId)?.name ?? p.clientId} — ${p.name}`,
        })),
      )
    })()
    return () => {
      cancelled = true
    }
  }, [open])

  // Controladores da planta escolhida, para ligar sensores.
  useEffect(() => {
    if (!open || !input.plantId || !isSensor) {
      setControllers([])
      return
    }
    let cancelled = false
    void (async () => {
      const list = await assetService.listControllers(input.plantId, asset?.id)
      if (!cancelled) setControllers(list)
    })()
    return () => {
      cancelled = true
    }
  }, [open, input.plantId, isSensor, asset?.id])

  const setField = <K extends keyof AssetInput>(field: K, value: AssetInput[K]) => {
    setInput((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => {
      if (!prev[field as string]) return prev
      const next = { ...prev }
      delete next[field as string]
      return next
    })
  }

  const controllerLabel = useMemo(
    () => (controller: AssetView) => `${controller.model} (${controller.serialNumber})`,
    [],
  )

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setFormError('')
    const nextErrors: Record<string, string> = {}
    if (!input.plantId) nextErrors.plantId = 'Planta é obrigatória.'
    if (!input.model.trim()) nextErrors.model = 'Modelo é obrigatório.'
    if (!input.serialNumber.trim()) nextErrors.serialNumber = 'Número de série é obrigatório.'
    if (!input.installedAt) nextErrors.installedAt = 'Data de instalação é obrigatória.'
    if (isSensor) {
      if (!input.installationPoint?.trim()) {
        nextErrors.installationPoint = 'Ponto de instalação é obrigatório para sensor de umidade.'
      }
      if (!input.controllerId) {
        nextErrors.controllerId = 'Selecione o controlador ao qual o sensor está ligado.'
      }
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSaving(true)
    try {
      const payload: AssetInput = {
        ...input,
        model: input.model.trim(),
        serialNumber: input.serialNumber.trim(),
        installationPoint: isSensor ? input.installationPoint?.trim() : '',
        controllerId: isSensor ? input.controllerId : '',
        warrantyUntil: input.warrantyUntil || undefined,
        programVersion: input.programVersion?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
      }
      const saved = asset
        ? await assetService.update(asset.id, payload)
        : await assetService.create(payload)
      onOpenChange(false)
      onSaved(saved)
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Não foi possível salvar o ativo.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar ativo' : 'Novo ativo'}</DialogTitle>
          <DialogDescription>
            Equipamento Condutiva instalado em um cliente/planta.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
          <div className="grid gap-1.5">
            <Label htmlFor="asset-plant">Cliente / planta *</Label>
            <Select value={input.plantId} onValueChange={(value) => setField('plantId', value)}>
              <SelectTrigger id="asset-plant" aria-invalid={Boolean(errors.plantId)}>
                <SelectValue placeholder="Selecione o cliente e a planta" />
              </SelectTrigger>
              <SelectContent>
                {plantOptions.map((option) => (
                  <SelectItem key={option.plantId} value={option.plantId}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldError message={errors.plantId} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="asset-type">Tipo *</Label>
              <Select
                value={input.type}
                onValueChange={(value) => setField('type', value as AssetType)}
              >
                <SelectTrigger id="asset-type">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {ASSET_TYPE_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="asset-model">Modelo e variante *</Label>
              <Input
                id="asset-model"
                value={input.model}
                onChange={(event) => setField('model', event.target.value)}
                placeholder="Ex.: SG4200 6 fios cilíndrico"
                aria-invalid={Boolean(errors.model)}
              />
              <FieldError message={errors.model} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="asset-serial">Número de série *</Label>
              <Input
                id="asset-serial"
                value={input.serialNumber}
                onChange={(event) => setField('serialNumber', event.target.value)}
                placeholder="Ex.: SG4-2210-0087"
                aria-invalid={Boolean(errors.serialNumber)}
              />
              <FieldError message={errors.serialNumber} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="asset-program">Versão do programa</Label>
              <Input
                id="asset-program"
                value={input.programVersion ?? ''}
                onChange={(event) => setField('programVersion', event.target.value)}
                placeholder="Ex.: CG1300 com Consec 7.1"
              />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="asset-installed">Data de instalação *</Label>
              <Input
                id="asset-installed"
                type="date"
                value={input.installedAt}
                onChange={(event) => setField('installedAt', event.target.value)}
                aria-invalid={Boolean(errors.installedAt)}
              />
              <FieldError message={errors.installedAt} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="asset-warranty">Fim de garantia</Label>
              <Input
                id="asset-warranty"
                type="date"
                value={input.warrantyUntil ?? ''}
                onChange={(event) => setField('warrantyUntil', event.target.value)}
              />
            </div>
          </div>

          {isSensor && (
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="grid gap-1.5">
                <Label htmlFor="asset-point">Ponto de instalação *</Label>
                <Input
                  id="asset-point"
                  value={input.installationPoint ?? ''}
                  onChange={(event) => setField('installationPoint', event.target.value)}
                  placeholder="Ex.: entrada do secador"
                  aria-invalid={Boolean(errors.installationPoint)}
                />
                <FieldError message={errors.installationPoint} />
              </div>
              <div className="grid gap-1.5">
                <Label htmlFor="asset-controller">Ligado ao controlador *</Label>
                <Select
                  value={input.controllerId ?? ''}
                  onValueChange={(value) => setField('controllerId', value)}
                >
                  <SelectTrigger id="asset-controller" aria-invalid={Boolean(errors.controllerId)}>
                    <SelectValue placeholder="Selecione o controlador" />
                  </SelectTrigger>
                  <SelectContent>
                    {controllers.length === 0 && (
                      <div className="px-2 py-1.5 text-sm text-muted-foreground">
                        Nenhum controlador nesta planta
                      </div>
                    )}
                    {controllers.map((controller) => (
                      <SelectItem key={controller.id} value={controller.id}>
                        {controllerLabel(controller)}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <FieldError message={errors.controllerId} />
              </div>
            </div>
          )}

          <div className="grid gap-1.5">
            <Label htmlFor="asset-notes">Observações</Label>
            <Textarea
              id="asset-notes"
              value={input.notes ?? ''}
              onChange={(event) => setField('notes', event.target.value)}
              rows={2}
            />
          </div>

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
              {editing ? 'Salvar alterações' : 'Cadastrar ativo'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
