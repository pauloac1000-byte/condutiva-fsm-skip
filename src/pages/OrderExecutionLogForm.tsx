/**
 * Formulário "Peças usadas e horas trabalhadas" do diálogo de Detalhes da OS.
 * Persistência exclusivamente via orderDeliverablesService.saveExecutionLog
 * (order.partsUsed / order.workHours); aqui é só interface.
 */
import { useEffect, useState } from 'react'
import { Loader2, Plus, Trash2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import type { UsedPartItem } from '@/services/orderDeliverables'

export function ExecutionLogForm({
  partsUsed,
  workHours,
  typicalParts,
  canEdit,
  busy,
  onSave,
}: {
  partsUsed: UsedPartItem[]
  workHours?: number
  /** Peças típicas do tipo de serviço (catálogo) oferecidas como sugestão. */
  typicalParts: string[]
  canEdit: boolean
  busy: boolean
  onSave: (parts: UsedPartItem[], hours: number | undefined) => void
}) {
  const [parts, setParts] = useState<UsedPartItem[]>(partsUsed)
  const [hours, setHours] = useState(workHours !== undefined ? String(workHours) : '')
  const [name, setName] = useState('')
  const [quantity, setQuantity] = useState('1')
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    setParts(partsUsed)
    setHours(workHours !== undefined ? String(workHours) : '')
  }, [partsUsed, workHours])

  function addPart() {
    const trimmed = name.trim()
    const qty = Number(quantity)
    if (!trimmed) {
      setError('Informe o nome da peça.')
      return
    }
    if (!Number.isFinite(qty) || qty < 1) {
      setError('A quantidade deve ser no mínimo 1.')
      return
    }
    setError(null)
    setParts((current) => [
      ...current.filter((part) => part.name.toLowerCase() !== trimmed.toLowerCase()),
      { id: `peca-${Date.now()}`, name: trimmed, quantity: Math.floor(qty) },
    ])
    setName('')
    setQuantity('1')
  }

  const parsedHours = hours.trim() === '' ? undefined : Number(hours.replace(',', '.'))
  const hoursInvalid =
    parsedHours !== undefined && (!Number.isFinite(parsedHours) || parsedHours < 0)

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        {parts.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nenhuma peça registrada.</p>
        ) : (
          <ul className="space-y-1" role="list">
            {parts.map((part) => (
              <li
                key={part.id}
                className="flex items-center justify-between gap-2 rounded-lg border border-border bg-muted/25 px-3 py-2 text-sm"
              >
                <span className="min-w-0 truncate">
                  <span className="font-semibold">{part.quantity}×</span> {part.name}
                </span>
                {canEdit && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    aria-label={`Remover peça ${part.name}`}
                    disabled={busy}
                    onClick={() =>
                      setParts((current) => current.filter((item) => item.id !== part.id))
                    }
                  >
                    <Trash2 className="size-4" aria-hidden="true" />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>

      {canEdit && (
        <div className="space-y-3 rounded-xl border border-border bg-card p-3">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_5rem_auto] sm:items-end">
            <div className="space-y-1.5">
              <Label htmlFor="peca-nome">Peça</Label>
              <Input
                id="peca-nome"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="Nome da peça"
                list="pecas-tipicas"
                autoComplete="off"
              />
              <datalist id="pecas-tipicas">
                {typicalParts.map((part) => (
                  <option key={part} value={part} />
                ))}
              </datalist>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="peca-quantidade">Qtd.</Label>
              <Input
                id="peca-quantidade"
                type="number"
                inputMode="numeric"
                min={1}
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
              />
            </div>
            <Button type="button" variant="outline" onClick={addPart} disabled={busy}>
              <Plus className="mr-1.5 size-4" aria-hidden="true" />
              Adicionar
            </Button>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="horas-trabalhadas">Horas trabalhadas</Label>
            <Input
              id="horas-trabalhadas"
              type="number"
              inputMode="decimal"
              step="0.5"
              min={0}
              value={hours}
              onChange={(event) => setHours(event.target.value)}
              placeholder="Ex.: 3,5"
            />
          </div>
          {error && (
            <p role="alert" className="text-xs font-medium text-[#B32222]">
              {error}
            </p>
          )}
          <Button
            type="button"
            disabled={busy || hoursInvalid}
            onClick={() => onSave(parts, parsedHours)}
          >
            {busy && <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />}
            Salvar registro de execução
          </Button>
        </div>
      )}
      {!canEdit && (
        <p className="text-sm text-muted-foreground">
          Horas trabalhadas:{' '}
          <span className="font-semibold text-foreground">
            {workHours !== undefined ? `${workHours} h` : 'não registradas'}
          </span>
        </p>
      )}
    </div>
  )
}
