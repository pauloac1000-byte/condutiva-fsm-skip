import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, MapPin, Search, ShieldCheck, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { clientService } from '@/services/clientService'
import { cn } from '@/lib/utils'

export interface SuggestedClientData {
  clientId: string
  clientName: string
  cnpj: string
  erpCode: string
  segment: string
  contact: string
  phone: string
  plantId?: string
  plantName?: string
  plantAddress?: string
  plantCity?: string
  plantState?: string
  accessHours?: string
  securityRequirements?: string
}

export type ClientFieldKey =
  | 'clientName'
  | 'cnpj'
  | 'erpCode'
  | 'segment'
  | 'contact'
  | 'phone'
  | 'plantName'
  | 'plantAddress'
  | 'accessHours'
  | 'securityRequirements'

const FIELD_LABELS: Record<ClientFieldKey, string> = {
  clientName: 'Razão social',
  cnpj: 'CNPJ',
  erpCode: 'Código ERP M8',
  segment: 'Segmento',
  contact: 'Contato',
  phone: 'Telefone/WhatsApp',
  plantName: 'Planta',
  plantAddress: 'Endereço da planta',
  accessHours: 'Horário de acesso',
  securityRequirements: 'Exigências de segurança',
}

interface OrderClientAutocompleteProps {
  /** Texto digitado no campo de cliente da OS. */
  value: string
  onChange: (value: string) => void
  /** Dados já aplicados na OS (aprovados). */
  applied: SuggestedClientData | null
  onApply: (data: SuggestedClientData) => void
  onClearApplied: () => void
}

interface Suggestion {
  clientId: string
  clientName: string
  cnpj: string
  erpCode: string
  segment: string
  contact: string
  phone: string
  plants: Array<{
    plantId: string
    plantName: string
    plantAddress: string
    plantCity: string
    plantState: string
    accessHours: string
    securityRequirements: string
  }>
}

export function OrderClientAutocomplete({
  value,
  onChange,
  applied,
  onApply,
  onClearApplied,
}: OrderClientAutocompleteProps) {
  const [suggestions, setSuggestions] = useState<Suggestion[]>([])
  const [open, setOpen] = useState(false)
  const [highlighted, setHighlighted] = useState(0)
  const [pending, setPending] = useState<SuggestedClientData | null>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const listRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    let active = true
    if (!value.trim()) {
      setSuggestions([])
      setOpen(false)
      return
    }
    clientService
      .suggestForOrder(value.trim())
      .then((result) => {
        if (!active) return
        setSuggestions(result)
        setOpen(result.length > 0)
        setHighlighted(0)
      })
      .catch(() => {
        if (active) setSuggestions([])
      })
    return () => {
      active = false
    }
  }, [value])

  useEffect(() => {
    function onDocClick(event: MouseEvent) {
      if (!containerRef.current?.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', onDocClick)
    return () => document.removeEventListener('mousedown', onDocClick)
  }, [])

  function buildSuggestion(
    s: Suggestion,
    plant?: Suggestion['plants'][number],
  ): SuggestedClientData {
    return {
      clientId: s.clientId,
      clientName: s.clientName,
      cnpj: s.cnpj,
      erpCode: s.erpCode,
      segment: s.segment,
      contact: s.contact,
      phone: s.phone,
      plantId: plant?.plantId,
      plantName: plant?.plantName,
      plantAddress: plant?.plantAddress,
      plantCity: plant?.plantCity,
      plantState: plant?.plantState,
      accessHours: plant?.accessHours,
      securityRequirements: plant?.securityRequirements,
    }
  }

  function selectClientOnly(s: Suggestion) {
    const data = buildSuggestion(s)
    if (s.plants.length === 1) {
      // Um único vínculo possível: abre o painel de revisão já com a planta.
      setPending(buildSuggestion(s, s.plants[0]))
    } else {
      setPending(data)
    }
    setOpen(false)
  }

  function selectPlant(s: Suggestion, plant: Suggestion['plants'][number]) {
    setPending(buildSuggestion(s, plant))
    setOpen(false)
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLInputElement>) {
    if (!open || suggestions.length === 0) return
    if (event.key === 'ArrowDown') {
      event.preventDefault()
      setHighlighted((prev) => (prev + 1) % suggestions.length)
    } else if (event.key === 'ArrowUp') {
      event.preventDefault()
      setHighlighted((prev) => (prev - 1 + suggestions.length) % suggestions.length)
    } else if (event.key === 'Enter') {
      event.preventDefault()
      const s = suggestions[highlighted]
      if (s) selectClientOnly(s)
    } else if (event.key === 'Escape') {
      setOpen(false)
    }
  }

  useEffect(() => {
    if (!open) return
    listRef.current
      ?.querySelectorAll('[data-suggestion-item]')
      ?.[highlighted]?.scrollIntoView({ block: 'nearest' })
  }, [highlighted, open])

  const pendingFields = useMemo(() => {
    if (!pending) return [] as Array<{ key: ClientFieldKey; value: string }>
    const entries: Array<[ClientFieldKey, string | undefined]> = [
      ['clientName', pending.clientName],
      ['cnpj', pending.cnpj],
      ['erpCode', pending.erpCode],
      ['segment', pending.segment],
      ['contact', pending.contact],
      ['phone', pending.phone],
      ['plantName', pending.plantName],
      ['plantAddress', pending.plantAddress],
      ['accessHours', pending.accessHours],
      ['securityRequirements', pending.securityRequirements],
    ]
    return entries
      .filter(([, v]) => typeof v === 'string' && v.trim() !== '')
      .map(([key, v]) => ({ key, value: v as string }))
  }, [pending])

  return (
    <div className="space-y-2">
      <div ref={containerRef} className="relative">
        <Label htmlFor="order-client-search">Cliente (busca no cadastro)</Label>
        <div className="relative mt-1.5">
          <Search
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
            aria-hidden="true"
          />
          <Input
            id="order-client-search"
            role="combobox"
            aria-expanded={open}
            aria-controls="order-client-suggestions"
            aria-autocomplete="list"
            autoComplete="off"
            placeholder="Digite razão social, CNPJ ou código ERP…"
            value={value}
            onChange={(e) => {
              onChange(e.target.value)
              if (!e.target.value.trim()) {
                setPending(null)
              }
            }}
            onFocus={() => {
              if (suggestions.length > 0) setOpen(true)
            }}
            onKeyDown={handleKeyDown}
            className="pl-9"
          />
        </div>

        {open && suggestions.length > 0 && (
          <ul
            id="order-client-suggestions"
            ref={listRef}
            role="listbox"
            aria-label="Sugestões de clientes cadastrados"
            className="absolute z-50 mt-1 max-h-72 w-full overflow-y-auto rounded-md border bg-popover shadow-md"
          >
            {suggestions.map((s, index) => (
              <li key={s.clientId} data-suggestion-item>
                <button
                  type="button"
                  role="option"
                  aria-selected={index === highlighted}
                  className={cn(
                    'w-full px-3 py-2 text-left text-sm transition-colors',
                    index === highlighted
                      ? 'bg-[#B9D232]/15 focus-visible:outline-none'
                      : 'hover:bg-muted',
                  )}
                  onClick={() => selectClientOnly(s)}
                  onMouseEnter={() => setHighlighted(index)}
                >
                  <span className="block font-medium text-foreground">{s.clientName}</span>
                  <span className="block text-xs text-muted-foreground">
                    CNPJ {s.cnpj} · ERP {s.erpCode}
                    {s.plants.length > 0 && ` · ${s.plants.length} planta(s)`}
                  </span>
                  {s.plants.length > 0 && (
                    <span className="mt-1 block space-y-0.5">
                      {s.plants.map((plant) => (
                        <span
                          key={plant.plantId}
                          className="flex items-center gap-1 text-xs text-[#4D7C0F] hover:underline"
                          role="button"
                          tabIndex={0}
                          onClick={(e) => {
                            e.stopPropagation()
                            selectPlant(s, plant)
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault()
                              e.stopPropagation()
                              selectPlant(s, plant)
                            }
                          }}
                        >
                          <MapPin className="size-3" aria-hidden="true" />
                          {plant.plantName} — {plant.plantCity}/{plant.plantState}
                        </span>
                      ))}
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>

      {pending && (
        <div
          className="rounded-lg border border-[#B9D232]/40 bg-[#B9D232]/[0.08] p-3"
          role="region"
          aria-label="Revisão dos dados sugeridos"
        >
          <div className="mb-2 flex items-center gap-2">
            <ShieldCheck className="size-4 text-[#4D7C0F]" aria-hidden="true" />
            <p className="text-sm font-semibold text-foreground">Aprovar dados sugeridos</p>
          </div>
          <p className="mb-2 text-xs text-muted-foreground">
            Confira os campos destacados antes de gravar na ordem de serviço.
          </p>
          <dl className="space-y-1">
            {pendingFields.map(({ key, value: fieldValue }) => (
              <div key={key} className="grid grid-cols-[minmax(7rem,auto)_1fr] gap-2 text-xs">
                <dt className="font-medium text-[#4D7C0F]">{FIELD_LABELS[key]}:</dt>
                <dd className="rounded bg-[#B9D232]/25 px-1.5 font-medium text-foreground">
                  {fieldValue}
                </dd>
              </div>
            ))}
          </dl>
          <div className="mt-3 flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              onClick={() => {
                onApply(pending)
                setPending(null)
              }}
            >
              <Check className="size-3.5" aria-hidden="true" />
              Aprovar e aplicar na OS
            </Button>
            <Button type="button" size="sm" variant="outline" onClick={() => setPending(null)}>
              <X className="size-3.5" aria-hidden="true" />
              Descartar
            </Button>
          </div>
        </div>
      )}

      {applied && !pending && (
        <div
          className="rounded-lg border border-[#B9D232]/30 bg-[#B9D232]/[0.06] px-3 py-2 text-xs"
          role="status"
        >
          <span className="font-semibold text-[#4D7C0F]">Dados aplicados na OS:</span>{' '}
          <span className="text-foreground">
            {applied.clientName}
            {applied.plantName ? ` — ${applied.plantName}` : ''}
          </span>{' '}
          ({applied.cnpj} · ERP {applied.erpCode})
          <button
            type="button"
            className="ml-2 font-medium text-destructive underline-offset-2 hover:underline"
            onClick={onClearApplied}
          >
            Remover
          </button>
        </div>
      )}
    </div>
  )
}
