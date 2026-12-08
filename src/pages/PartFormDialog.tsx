import { useEffect, useState } from 'react'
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
import { FieldError } from './ClientForms'
import { type PartInput, type PartView, inventoryService } from '@/services/inventoryService'

interface PartFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Peça em edição; indefinido = novo cadastro. */
  part?: PartView
  onSaved: () => void
}

const emptyForm: PartInput = {
  code: '',
  description: '',
  compatibleEquipment: [],
  cost: 0,
  reorderPoint: 0,
}

const emptyText = {
  code: '',
  description: '',
  compatible: '',
  cost: '',
  reorderPoint: '',
}

/**
 * Diálogo de cadastro/edição de peça do estoque, no padrão dos diálogos do app
 * (campos com Label + FieldError, rodapé com Cancelar/Salvar).
 */
export function PartFormDialog({ open, onOpenChange, part, onSaved }: PartFormDialogProps) {
  const [text, setText] = useState(emptyText)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState('')
  const [saving, setSaving] = useState(false)
  const editing = Boolean(part)

  useEffect(() => {
    if (!open) return
    setErrors({})
    setFormError('')
    if (part) {
      setText({
        code: part.code,
        description: part.description,
        compatible: part.compatibleEquipment.join(', '),
        cost: String(part.cost).replace('.', ','),
        reorderPoint: String(part.reorderPoint),
      })
    } else {
      setText(emptyText)
    }
  }, [open, part])

  function setField(field: keyof typeof emptyText, value: string) {
    setText((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => {
      if (!prev[field]) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  const parseCost = (raw: string) => Number(raw.replace(/\./g, '').replace(',', '.'))

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setFormError('')
    const nextErrors: Record<string, string> = {}
    if (!text.code.trim()) nextErrors.code = 'Código é obrigatório.'
    if (!text.description.trim()) nextErrors.description = 'Descrição é obrigatória.'
    const cost = parseCost(text.cost)
    if (!text.cost.trim() || !Number.isFinite(cost) || cost < 0) {
      nextErrors.cost = 'Custo deve ser um valor em reais maior ou igual a zero.'
    }
    const reorder = Number(text.reorderPoint)
    if (!text.reorderPoint.trim() || !Number.isInteger(reorder) || reorder < 0) {
      nextErrors.reorderPoint =
        'Ponto de reposição deve ser um número inteiro maior ou igual a zero.'
    }
    setErrors(nextErrors)
    if (Object.keys(nextErrors).length > 0) return

    setSaving(true)
    try {
      const compatible = text.compatible
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
      const payload: PartInput = {
        ...emptyForm,
        code: text.code.trim(),
        description: text.description.trim(),
        compatibleEquipment: compatible,
        cost,
        reorderPoint: reorder,
      }
      if (part) {
        await inventoryService.updatePart(part.id, payload)
      } else {
        await inventoryService.createPart(payload)
      }
      onOpenChange(false)
      onSaved()
    } catch (error) {
      setFormError(error instanceof Error ? error.message : 'Não foi possível salvar a peça.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{editing ? 'Editar peça' : 'Nova peça'}</DialogTitle>
          <DialogDescription>
            Cadastro de peça do almoxarifado, com equipamentos compatíveis e ponto de reposição.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label htmlFor="part-code">Código *</Label>
              <Input
                id="part-code"
                value={text.code}
                onChange={(event) => setField('code', event.target.value)}
                placeholder="Ex.: PC-1001"
                aria-invalid={Boolean(errors.code)}
              />
              <FieldError message={errors.code} />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="part-cost">Custo (R$) *</Label>
              <Input
                id="part-cost"
                inputMode="decimal"
                value={text.cost}
                onChange={(event) => setField('cost', event.target.value)}
                placeholder="Ex.: 129,90"
                aria-invalid={Boolean(errors.cost)}
              />
              <FieldError message={errors.cost} />
            </div>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="part-description">Descrição *</Label>
            <Input
              id="part-description"
              value={text.description}
              onChange={(event) => setField('description', event.target.value)}
              placeholder="Ex.: Cabo de sensor de umidade — 5 m"
              aria-invalid={Boolean(errors.description)}
            />
            <FieldError message={errors.description} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="grid gap-1.5 sm:col-span-2">
              <Label htmlFor="part-compatible">Equipamentos compatíveis</Label>
              <Input
                id="part-compatible"
                value={text.compatible}
                onChange={(event) => setField('compatible', event.target.value)}
                placeholder="Separe por vírgula. Ex.: Sensor de Umidade, Controlador"
                aria-describedby="part-compatible-help"
              />
              <p id="part-compatible-help" className="text-xs text-muted-foreground">
                Nomes de tipos de equipamento, separados por vírgula.
              </p>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="part-reorder">Ponto de reposição *</Label>
              <Input
                id="part-reorder"
                inputMode="numeric"
                value={text.reorderPoint}
                onChange={(event) => setField('reorderPoint', event.target.value)}
                placeholder="Ex.: 5"
                aria-invalid={Boolean(errors.reorderPoint)}
              />
              <FieldError message={errors.reorderPoint} />
            </div>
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
              {editing ? 'Salvar alterações' : 'Cadastrar peça'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
