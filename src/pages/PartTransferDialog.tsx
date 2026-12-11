import { useEffect, useMemo, useState } from 'react'
import { ArrowLeftRight, Loader2 } from 'lucide-react'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { FieldError } from './ClientForms'
import { type PartView, type StockLocation, inventoryService } from '@/services/inventoryService'

interface TransferDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  part: PartView
  locations: StockLocation[]
  onTransferred: () => void
}

/** Diálogo de transferência de unidades entre locais (origem → destino). */
export function PartTransferDialog({
  open,
  onOpenChange,
  part,
  locations,
  onTransferred,
}: TransferDialogProps) {
  const [fromId, setFromId] = useState('')
  const [toId, setToId] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [error, setError] = useState('')
  const [fieldError, setFieldError] = useState('')
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    if (!open) return
    setError('')
    setFieldError('')
    setQuantity('1')
    const locationsWithStock = locations.filter((loc) => (part?.stock?.[loc.id] ?? 0) > 0)
    const first = locationsWithStock[0] ?? locations[0]
    const second = locationsWithStock[1] ?? locations.find((loc) => loc.id !== first?.id)
    setFromId(first?.id ?? '')
    setToId(second?.id ?? '')
  }, [open, part, locations])

  const available = useMemo(() => part?.stock?.[fromId] ?? 0, [part, fromId])
  const fromLabel = locations.find((loc) => loc.id === fromId)?.label ?? ''
  const toLabel = locations.find((loc) => loc.id === toId)?.label ?? ''

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setError('')
    setFieldError('')
    const qty = Number(quantity)
    if (!fromId || !toId) {
      setError('Escolha a origem e o destino da transferência.')
      return
    }
    if (fromId === toId) {
      setError('Origem e destino devem ser locais diferentes.')
      return
    }
    if (!Number.isInteger(qty) || qty <= 0) {
      setFieldError('Informe uma quantidade inteira maior que zero.')
      return
    }
    setSaving(true)
    try {
      await inventoryService.transfer({
        partId: part.id,
        fromLocationId: fromId,
        toLocationId: toId,
        quantity: qty,
      })
      onOpenChange(false)
      onTransferred()
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'Não foi possível transferir.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Transferir peça</DialogTitle>
          <DialogDescription>
            {part.code} — {part.description}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="grid gap-4" noValidate>
          <div className="grid gap-1.5">
            <Label htmlFor="transfer-from">De (origem) *</Label>
            <Select
              value={fromId}
              onValueChange={(value) => {
                setFromId(value)
                if (value === toId) {
                  const other = locations.find((loc) => loc.id !== value)
                  setToId(other?.id ?? '')
                }
              }}
            >
              <SelectTrigger id="transfer-from">
                <SelectValue placeholder="Selecione a origem" />
              </SelectTrigger>
              <SelectContent>
                {locations.map((loc) => (
                  <SelectItem key={loc.id} value={loc.id}>
                    {loc.label} (saldo {part?.stock?.[loc.id] ?? 0})
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="transfer-to">Para (destino) *</Label>
            <Select value={toId} onValueChange={setToId}>
              <SelectTrigger id="transfer-to">
                <SelectValue placeholder="Selecione o destino" />
              </SelectTrigger>
              <SelectContent>
                {locations
                  .filter((loc) => loc.id !== fromId)
                  .map((loc) => (
                    <SelectItem key={loc.id} value={loc.id}>
                      {loc.label} (saldo {part?.stock?.[loc.id] ?? 0})
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>

          <div className="grid gap-1.5">
            <Label htmlFor="transfer-qty">Quantidade *</Label>
            <Input
              id="transfer-qty"
              inputMode="numeric"
              value={quantity}
              onChange={(event) => {
                setQuantity(event.target.value)
                setFieldError('')
              }}
              aria-invalid={Boolean(fieldError)}
            />
            <p className="text-xs text-muted-foreground">
              Saldo disponível em {fromLabel}: {available} unidade(s). Destino: {toLabel}.
            </p>
            <FieldError message={fieldError} />
          </div>

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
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
              {saving ? (
                <Loader2 className="mr-2 size-4 animate-spin" aria-hidden="true" />
              ) : (
                <ArrowLeftRight className="mr-2 size-4" aria-hidden="true" />
              )}
              Transferir
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
