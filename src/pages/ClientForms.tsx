import { useEffect, useMemo, useRef, useState } from 'react'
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
import { Textarea } from '@/components/ui/textarea'
import {
  SEGMENT_OPTIONS,
  clientService,
  ValidationError,
  type ClientInput,
  type PlantInput,
} from '@/services/clientService'
import { cn } from '@/lib/utils'

const UF_OPTIONS = [
  'AC',
  'AL',
  'AP',
  'AM',
  'BA',
  'CE',
  'DF',
  'ES',
  'GO',
  'MA',
  'MT',
  'MS',
  'MG',
  'PA',
  'PB',
  'PR',
  'PE',
  'PI',
  'RJ',
  'RN',
  'RS',
  'RO',
  'RR',
  'SC',
  'SP',
  'SE',
  'TO',
]

/** Mensagem de erro abaixo de um campo de formulário. */
function FieldErrorText({ message }: { message?: string }) {
  if (!message) return null
  return (
    <p className="text-xs font-medium text-destructive" role="alert">
      {message}
    </p>
  )
}

interface ClientFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSaved: () => void
}

const emptyClient: ClientInput = {
  name: '',
  cnpj: '',
  erpCode: '',
  segment: '' as ClientInput['segment'],
  city: '',
  state: '',
  contact: '',
  phone: '',
}

export function ClientFormDialog({ open, onOpenChange, onSaved }: ClientFormDialogProps) {
  const [form, setForm] = useState<ClientInput>(emptyClient)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const firstFieldRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setForm(emptyClient)
      setErrors({})
      setFormError(null)
      const timer = window.setTimeout(() => firstFieldRef.current?.focus(), 60)
      return () => window.clearTimeout(timer)
    }
  }, [open])

  function setField(field: keyof ClientInput, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => {
      if (!prev[field]) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setErrors({})
    setFormError(null)

    const found: Record<string, string> = {}
    if (!form.name.trim()) found.name = 'Informe a razão social.'
    if (!form.cnpj.trim()) found.cnpj = 'Informe o CNPJ.'
    if (!form.erpCode.trim()) found.erpCode = 'Informe o código no ERP M8.'
    if (!form.segment) found.segment = 'Selecione o segmento.'
    if (!form.city.trim()) found.city = 'Informe a cidade.'
    if (!form.state.trim()) found.state = 'Selecione a UF.'
    if (!form.contact.trim()) found.contact = 'Informe o contato.'
    if (!form.phone.trim()) found.phone = 'Informe o telefone/WhatsApp.'

    if (Object.keys(found).length > 0) {
      setErrors(found)
      setFormError('Revise os campos destacados antes de salvar.')
      return
    }

    setSaving(true)
    try {
      await clientService.create(form)
      onSaved()
      onOpenChange(false)
    } catch (error) {
      if (error instanceof ValidationError) {
        setFormError(error.message)
      } else {
        setFormError('Não foi possível salvar o cliente. Tente novamente.')
      }
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Novo cliente</DialogTitle>
          <DialogDescription>
            Cadastre a empresa para depois vincular as plantas onde a Condutiva atende.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="client-name">Razão social *</Label>
            <Input
              id="client-name"
              ref={firstFieldRef}
              value={form.name}
              onChange={(e) => setField('name', e.target.value)}
              autoComplete="off"
              aria-invalid={Boolean(errors.name)}
              className={cn(errors.name && 'border-destructive')}
            />
            <FieldErrorText message={errors.name} />
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="client-cnpj">CNPJ *</Label>
              <Input
                id="client-cnpj"
                value={form.cnpj}
                onChange={(e) => setField('cnpj', e.target.value)}
                inputMode="numeric"
                autoComplete="off"
                placeholder="00.000.000/0000-00"
                aria-invalid={Boolean(errors.cnpj)}
                className={cn(errors.cnpj && 'border-destructive')}
              />
              <FieldErrorText message={errors.cnpj} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="client-erp">Código ERP M8 *</Label>
              <Input
                id="client-erp"
                value={form.erpCode}
                onChange={(e) => setField('erpCode', e.target.value)}
                autoComplete="off"
                placeholder="M8-0000"
                aria-invalid={Boolean(errors.erpCode)}
                className={cn(errors.erpCode && 'border-destructive')}
              />
              <FieldErrorText message={errors.erpCode} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="client-segment">Segmento *</Label>
              <Select
                value={form.segment || undefined}
                onValueChange={(value) => setField('segment', value)}
              >
                <SelectTrigger
                  id="client-segment"
                  aria-invalid={Boolean(errors.segment)}
                  className={cn('w-full', errors.segment && 'border-destructive')}
                >
                  <SelectValue placeholder="Selecione o segmento" />
                </SelectTrigger>
                <SelectContent>
                  {SEGMENT_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldErrorText message={errors.segment} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="client-city">Cidade *</Label>
              <Input
                id="client-city"
                value={form.city}
                onChange={(e) => setField('city', e.target.value)}
                autoComplete="off"
                aria-invalid={Boolean(errors.city)}
                className={cn(errors.city && 'border-destructive')}
              />
              <FieldErrorText message={errors.city} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="client-state">UF *</Label>
              <Select
                value={form.state || undefined}
                onValueChange={(value) => setField('state', value)}
              >
                <SelectTrigger
                  id="client-state"
                  aria-invalid={Boolean(errors.state)}
                  className={cn('w-full', errors.state && 'border-destructive')}
                >
                  <SelectValue placeholder="UF" />
                </SelectTrigger>
                <SelectContent>
                  {UF_OPTIONS.map((uf) => (
                    <SelectItem key={uf} value={uf}>
                      {uf}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldErrorText message={errors.state} />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="client-contact">Contato *</Label>
              <Input
                id="client-contact"
                value={form.contact}
                onChange={(e) => setField('contact', e.target.value)}
                autoComplete="off"
                aria-invalid={Boolean(errors.contact)}
                className={cn(errors.contact && 'border-destructive')}
              />
              <FieldErrorText message={errors.contact} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="client-phone">Telefone / WhatsApp *</Label>
            <Input
              id="client-phone"
              type="tel"
              value={form.phone}
              onChange={(e) => setField('phone', e.target.value)}
              autoComplete="off"
              placeholder="(00) 00000-0000"
              aria-invalid={Boolean(errors.phone)}
              className={cn(errors.phone && 'border-destructive')}
            />
            <FieldErrorText message={errors.phone} />
          </div>

          {formError && (
            <p
              className="rounded-md bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
              role="alert"
            >
              {formError}
            </p>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Salvando…' : 'Salvar cliente'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export { FieldErrorText as FieldError }

interface PlantFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  clients: Array<{ id: string; name: string }>
  defaultClientId?: string
  onSaved: () => void
}

const emptyPlant: PlantInput = {
  clientId: '',
  name: '',
  address: '',
  city: '',
  state: '',
  latitude: undefined,
  longitude: undefined,
  accessHours: '',
  securityRequirements: '',
}

export function PlantFormDialog({
  open,
  onOpenChange,
  clients,
  defaultClientId,
  onSaved,
}: PlantFormDialogProps) {
  const [form, setForm] = useState<PlantInput>(emptyPlant)
  const [latText, setLatText] = useState('')
  const [lngText, setLngText] = useState('')
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const firstFieldRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (open) {
      setForm({ ...emptyPlant, clientId: defaultClientId ?? '' })
      setLatText('')
      setLngText('')
      setErrors({})
      setFormError(null)
      const timer = window.setTimeout(() => firstFieldRef.current?.focus(), 60)
      return () => window.clearTimeout(timer)
    }
  }, [open, defaultClientId])

  function setField(field: keyof PlantInput, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
    setErrors((prev) => {
      if (!prev[field]) return prev
      const next = { ...prev }
      delete next[field]
      return next
    })
  }

  function parseCoordinate(text: string): number | undefined {
    const normalized = text.trim().replace(',', '.')
    if (!normalized) return undefined
    const value = Number(normalized)
    return Number.isFinite(value) ? value : NaN
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    setErrors({})
    setFormError(null)

    const found: Record<string, string> = {}
    if (!form.clientId) found.clientId = 'Selecione o cliente.'
    if (!form.name.trim()) found.name = 'Informe o nome da planta.'
    if (!form.address.trim()) found.address = 'Informe o endereço completo.'
    if (!form.city.trim()) found.city = 'Informe a cidade.'
    if (!form.state.trim()) found.state = 'Selecione a UF.'
    if (!form.accessHours.trim()) found.accessHours = 'Informe o horário de acesso.'
    if (!form.securityRequirements.trim()) {
      found.securityRequirements = 'Informe as exigências de segurança.'
    }

    const latitude = parseCoordinate(latText)
    const longitude = parseCoordinate(lngText)
    if (Number.isNaN(latitude)) found.latitude = 'Latitude inválida (use número, ex.: -23.55).'
    if (Number.isNaN(longitude)) found.longitude = 'Longitude inválida (use número, ex.: -46.63).'

    if (Object.keys(found).length > 0) {
      setErrors(found)
      setFormError('Revise os campos destacados antes de salvar.')
      return
    }

    setSaving(true)
    try {
      await clientService.createPlant({
        ...form,
        latitude: latText.trim() ? latitude : undefined,
        longitude: lngText.trim() ? longitude : undefined,
      })
      onSaved()
      onOpenChange(false)
    } catch (error) {
      if (error instanceof ValidationError) {
        setFormError(error.message)
      } else {
        setFormError('Não foi possível salvar a planta. Tente novamente.')
      }
    } finally {
      setSaving(false)
    }
  }

  const clientOptions = useMemo(
    () => clients.map((client) => ({ value: client.id, label: client.name })),
    [clients],
  )

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
        <DialogHeader>
          <DialogTitle>Nova planta</DialogTitle>
          <DialogDescription>
            Cadastre a unidade onde a Condutiva atende, vinculada a um cliente.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="plant-client">Cliente *</Label>
            <Select
              value={form.clientId || undefined}
              onValueChange={(value) => setField('clientId', value)}
            >
              <SelectTrigger
                id="plant-client"
                aria-invalid={Boolean(errors.clientId)}
                className={cn('w-full', errors.clientId && 'border-destructive')}
              >
                <SelectValue placeholder="Selecione o cliente" />
              </SelectTrigger>
              <SelectContent>
                {clientOptions.map((option) => (
                  <SelectItem key={option.value} value={option.value}>
                    {option.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <FieldErrorText message={errors.clientId} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="plant-name">Nome da planta *</Label>
            <Input
              id="plant-name"
              ref={firstFieldRef}
              value={form.name}
              onChange={(e) => setField('name', e.target.value)}
              autoComplete="off"
              placeholder="Ex.: Planta Campinas — Fabril"
              aria-invalid={Boolean(errors.name)}
              className={cn(errors.name && 'border-destructive')}
            />
            <FieldErrorText message={errors.name} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="plant-address">Endereço completo *</Label>
            <Input
              id="plant-address"
              value={form.address}
              onChange={(e) => setField('address', e.target.value)}
              autoComplete="off"
              aria-invalid={Boolean(errors.address)}
              className={cn(errors.address && 'border-destructive')}
            />
            <FieldErrorText message={errors.address} />
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="plant-city">Cidade *</Label>
              <Input
                id="plant-city"
                value={form.city}
                onChange={(e) => setField('city', e.target.value)}
                autoComplete="off"
                aria-invalid={Boolean(errors.city)}
                className={cn(errors.city && 'border-destructive')}
              />
              <FieldErrorText message={errors.city} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plant-state">UF *</Label>
              <Select
                value={form.state || undefined}
                onValueChange={(value) => setField('state', value)}
              >
                <SelectTrigger
                  id="plant-state"
                  aria-invalid={Boolean(errors.state)}
                  className={cn('w-full', errors.state && 'border-destructive')}
                >
                  <SelectValue placeholder="UF" />
                </SelectTrigger>
                <SelectContent>
                  {UF_OPTIONS.map((uf) => (
                    <SelectItem key={uf} value={uf}>
                      {uf}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <FieldErrorText message={errors.state} />
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="plant-lat">Latitude</Label>
              <Input
                id="plant-lat"
                value={latText}
                onChange={(e) => setLatText(e.target.value)}
                inputMode="decimal"
                autoComplete="off"
                placeholder="-23.5505"
                aria-invalid={Boolean(errors.latitude)}
                className={cn(errors.latitude && 'border-destructive')}
              />
              <FieldErrorText message={errors.latitude} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="plant-lng">Longitude</Label>
              <Input
                id="plant-lng"
                value={lngText}
                onChange={(e) => setLngText(e.target.value)}
                inputMode="decimal"
                autoComplete="off"
                placeholder="-46.6333"
                aria-invalid={Boolean(errors.longitude)}
                className={cn(errors.longitude && 'border-destructive')}
              />
              <FieldErrorText message={errors.longitude} />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="plant-access">Horário de acesso *</Label>
            <Input
              id="plant-access"
              value={form.accessHours}
              onChange={(e) => setField('accessHours', e.target.value)}
              autoComplete="off"
              placeholder="Ex.: Seg a Sex, 7h às 17h"
              aria-invalid={Boolean(errors.accessHours)}
              className={cn(errors.accessHours && 'border-destructive')}
            />
            <FieldErrorText message={errors.accessHours} />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="plant-security">Exigências de segurança (NR, integração) *</Label>
            <Textarea
              id="plant-security"
              value={form.securityRequirements}
              onChange={(e) => setField('securityRequirements', e.target.value)}
              rows={3}
              placeholder="Ex.: NR-10; NR-35; integração de prestadores na portaria"
              aria-invalid={Boolean(errors.securityRequirements)}
              className={cn(errors.securityRequirements && 'border-destructive')}
            />
            <FieldErrorText message={errors.securityRequirements} />
          </div>

          {formError && (
            <p
              className="rounded-md bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
              role="alert"
            >
              {formError}
            </p>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancelar
            </Button>
            <Button type="submit" disabled={saving}>
              {saving ? 'Salvando…' : 'Salvar planta'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
