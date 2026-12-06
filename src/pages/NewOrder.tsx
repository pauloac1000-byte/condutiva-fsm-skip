import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, FilePlus2, Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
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
import { OrderClientAutocomplete, type SuggestedClientData } from '@/pages/OrderClientAutocomplete'
import { SEGMENT_OPTIONS } from '@/services/clientService'
import { orderService, type ServiceType } from '@/services/orderService'
import { useProfile } from '@/contexts/ProfileContext'
import { useToast } from '@/hooks/use-toast'

const SERVICE_TYPES: ServiceType[] = [
  'Instalação de Sensores',
  'Comissionamento de Automação',
  'Manutenção de Painel Elétrico',
  'Laudo Técnico',
  'Calibração',
]

const EMPTY_ERRORS = { client: '', type: '', description: '' }

export default function NewOrder() {
  const navigate = useNavigate()
  const { user } = useProfile()
  const { toast } = useToast()

  const [clientSearch, setClientSearch] = useState('')
  const [applied, setApplied] = useState<SuggestedClientData | null>(null)
  const [type, setType] = useState<ServiceType | ''>('')
  const [description, setDescription] = useState('')
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState(EMPTY_ERRORS)

  useEffect(() => {
    document.title = 'Nova ordem de serviço | Condutiva FSM'
  }, [])

  const canSubmit = useMemo(
    () => Boolean(applied && type && description.trim()),
    [applied, type, description],
  )

  function handleApply(data: SuggestedClientData) {
    setApplied(data)
    setClientSearch(data.clientName)
    setErrors((prev) => ({ ...prev, client: '' }))
  }

  function handleClearApplied() {
    setApplied(null)
  }

  function validate(): boolean {
    const next = { ...EMPTY_ERRORS }
    if (!applied) {
      next.client = 'Busque o cliente no cadastro e aprove os dados sugeridos antes de gravar a OS.'
    }
    if (!type) next.type = 'Informe o tipo de serviço.'
    if (!description.trim()) next.description = 'Informe a descrição do serviço.'
    setErrors(next)
    return !next.client && !next.type && !next.description
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (saving) return
    if (!validate() || !applied) return
    setSaving(true)
    try {
      const numericValue = value.trim() ? Number(value.replace(',', '.')) : undefined
      const order = await orderService.createManual({
        type: type as ServiceType,
        description: description.trim(),
        value: Number.isFinite(numericValue) ? numericValue : undefined,
        approvedClient: applied,
      })
      toast({
        title: `Ordem ${order.id} criada com os dados do cliente aprovados.`,
      })
      navigate('/')
    } catch (error) {
      toast({
        title:
          error instanceof Error ? error.message : 'Não foi possível criar a ordem de serviço.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-3xl space-y-6 px-4 py-8 md:px-6">
      <div className="space-y-1">
        <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
          <Link to="/">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Voltar ao painel
          </Link>
        </Button>
        <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
          Nova ordem de serviço
        </h1>
        <p className="text-sm text-muted-foreground">
          Busque o cliente no cadastro, aprove os dados sugeridos e grave a OS.
        </p>
      </div>

      <form onSubmit={handleSubmit} noValidate className="space-y-6">
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Cliente</CardTitle>
            <CardDescription>
              Os dados só são gravados na OS depois da sua aprovação no painel de revisão.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <OrderClientAutocomplete
              value={clientSearch}
              onChange={(value) => {
                setClientSearch(value)
                if (!value.trim()) setApplied(null)
              }}
              applied={applied}
              onApply={handleApply}
              onClearApplied={handleClearApplied}
            />
            {errors.client && (
              <p role="alert" className="text-sm font-medium text-destructive">
                {errors.client}
              </p>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-base">Serviço</CardTitle>
            <CardDescription>Detalhes do atendimento a ser executado.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="order-type">Tipo de serviço</Label>
              <Select
                value={type}
                onValueChange={(value) => {
                  setType(value as ServiceType)
                  setErrors((prev) => ({ ...prev, type: '' }))
                }}
              >
                <SelectTrigger id="order-type" aria-invalid={Boolean(errors.type)}>
                  <SelectValue placeholder="Selecione o tipo de serviço" />
                </SelectTrigger>
                <SelectContent>
                  {SERVICE_TYPES.map((serviceType) => (
                    <SelectItem key={serviceType} value={serviceType}>
                      {serviceType}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.type && (
                <p role="alert" className="text-sm font-medium text-destructive">
                  {errors.type}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="order-description">Descrição</Label>
              <Textarea
                id="order-description"
                value={description}
                onChange={(e) => {
                  setDescription(e.target.value)
                  if (e.target.value.trim()) {
                    setErrors((prev) => ({ ...prev, description: '' }))
                  }
                }}
                placeholder="Descreva o serviço a ser executado na planta do cliente…"
                rows={4}
                aria-invalid={Boolean(errors.description)}
              />
              {errors.description && (
                <p role="alert" className="text-sm font-medium text-destructive">
                  {errors.description}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="order-value">Valor estimado (R$)</Label>
              <Input
                id="order-value"
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                value={value}
                onChange={(e) => setValue(e.target.value)}
                placeholder="0,00"
              />
              <p className="text-xs text-muted-foreground">
                Opcional. Usado para acompanhamento financeiro.
              </p>
            </div>
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => navigate(-1)}>
            Cancelar
          </Button>
          <Button type="submit" disabled={!canSubmit || saving}>
            {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
            <FilePlus2 className="size-4" aria-hidden="true" />
            Abrir OS com dados aprovados
          </Button>
        </div>
      </form>
    </div>
  )
}
