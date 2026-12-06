/**
 * Painel "Aprovar cadastro sugerido" do fluxo de importação de OS.
 *
 * Mostra o cliente (razão social, CNPJ, código ERP M8, segmento, contato,
 * telefone/WhatsApp) e a planta (nome, endereço, cidade, UF, horário de
 * acesso, exigências de segurança) pré-preenchidos pelo parser do PDF,
 * editáveis, com aprovação por item. NADA é gravado sem aprovação explícita:
 * ao aprovar, o cliente e/ou a planta são criados via clientService e os
 * dados criados alimentam a OS — o técnico não digita nada.
 */
import { useState } from 'react'
import { Building2, Check, Loader2, MapPin, Sparkles, Undo2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { clientService, SEGMENT_OPTIONS, type SuggestedClientData } from '@/services/clientService'
import type { SuggestedRegistration } from '@/services/orderImportService'

interface SuggestedRegistrationPanelProps {
  registration: SuggestedRegistration
  /** Chamado após gravar o cadastro aprovado: preenche a OS com os dados criados. */
  onApproved: (data: SuggestedClientData) => void
  /** Descarta a sugestão (o operador prefere cadastrar por fora). */
  onDiscard: () => void
}

interface ClientFields {
  name: string
  cnpj: string
  erpCode: string
  segment: string
  city: string
  state: string
  contact: string
  phone: string
}

interface PlantFields {
  name: string
  address: string
  city: string
  state: string
  accessHours: string
  securityRequirements: string
}

export function SuggestedRegistrationPanel({
  registration,
  onApproved,
  onDiscard,
}: SuggestedRegistrationPanelProps) {
  const [client, setClient] = useState<ClientFields>({
    name: registration.client.name ?? '',
    cnpj: formatCnpjInput(registration.client.cnpj ?? ''),
    erpCode: registration.client.erpCode ?? '',
    segment: registration.client.segment ?? '',
    city: registration.client.city ?? '',
    state: registration.client.state ?? '',
    contact: registration.client.contact ?? '',
    phone: registration.client.phone ?? '',
  })
  const [plant, setPlant] = useState<PlantFields>({
    name: registration.plant.name ?? '',
    address: registration.plant.address ?? '',
    city: registration.plant.city ?? '',
    state: registration.plant.state ?? '',
    accessHours: registration.plant.accessHours ?? '',
    securityRequirements: registration.plant.securityRequirements ?? '',
  })
  const [approveClient, setApproveClient] = useState(true)
  const [approvePlant, setApprovePlant] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  function updateClient<K extends keyof ClientFields>(key: K, value: ClientFields[K]) {
    setClient((prev) => ({ ...prev, [key]: value }))
  }

  function updatePlant<K extends keyof PlantFields>(key: K, value: PlantFields[K]) {
    setPlant((prev) => ({ ...prev, [key]: value }))
  }

  /** Aprova os itens marcados: cria cliente e/ou planta pela camada de serviços. */
  async function handleApprove() {
    setError('')
    if (approveClient && client.cnpj.replace(/\D/g, '').length !== 14) {
      setError('Confirme o CNPJ do cliente com 14 dígitos antes de aprovar o cadastro.')
      return
    }
    if (approvePlant && !plant.name.trim()) {
      setError('Informe o nome da planta antes de aprovar o cadastro dela.')
      return
    }
    setSaving(true)
    try {
      let createdClient: Awaited<ReturnType<typeof clientService.create>> | undefined
      let createdPlant: Awaited<ReturnType<typeof clientService.createPlant>> | undefined
      if (approveClient) {
        createdClient = await clientService.create({
          name: client.name.trim(),
          cnpj: client.cnpj.trim(),
          erpCode: client.erpCode.trim(),
          segment: client.segment || 'Outros',
          city: client.city.trim(),
          state: client.state.trim(),
          contact: client.contact.trim(),
          phone: client.phone.trim(),
        })
      }
      if (approvePlant) {
        if (!createdClient) {
          setError('Para aprovar a planta, aprove também o cadastro do cliente (dono da planta).')
          setSaving(false)
          return
        }
        createdPlant = await clientService.createPlant({
          clientId: createdClient.id,
          name: plant.name.trim(),
          address: plant.address.trim(),
          city: plant.city.trim(),
          state: plant.state.trim(),
          accessHours: plant.accessHours.trim(),
          securityRequirements: plant.securityRequirements.trim(),
        })
      }
      onApproved({
        clientId: createdClient?.id ?? '',
        clientName: createdClient?.name ?? client.name.trim(),
        cnpj: createdClient?.cnpj ?? client.cnpj.trim(),
        erpCode: createdClient?.erpCode ?? client.erpCode.trim(),
        segment: createdClient?.segment ?? client.segment,
        contact: createdClient?.contact ?? client.contact.trim(),
        phone: createdClient?.phone ?? client.phone.trim(),
        plantId: createdPlant?.id,
        plantName: createdPlant?.name ?? (plant.name.trim() || undefined),
        plantAddress: createdPlant?.address ?? (plant.address.trim() || undefined),
        plantCity: createdPlant?.city ?? (plant.city.trim() || undefined),
        plantState: createdPlant?.state ?? (plant.state.trim() || undefined),
        accessHours: createdPlant?.accessHours ?? (plant.accessHours.trim() || undefined),
        securityRequirements:
          createdPlant?.securityRequirements ?? (plant.securityRequirements.trim() || undefined),
      })
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Não foi possível gravar o cadastro aprovado. Revise os dados e tente de novo.',
      )
    } finally {
      setSaving(false)
    }
  }

  return (
    <Card className="border-[#B9D232]/50 bg-[#B9D232]/[0.06]">
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Sparkles className="size-4 text-[#4D7C0F]" aria-hidden="true" />
          Aprovar cadastro sugerido
        </CardTitle>
        <CardDescription>
          Dados extraídos do PDF da OS. Revise, edite o que precisar e aprove por item — só o que
          for aprovado é gravado no cadastro, já vinculado à OS.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-5">
        {/* Cliente */}
        <fieldset className="space-y-3 rounded-md border bg-white/70 p-3">
          <legend className="flex items-center gap-2 px-1 text-sm font-semibold text-foreground">
            <Building2 className="size-4 text-[#4D7C0F]" aria-hidden="true" />
            Cliente
          </legend>
          <div className="flex items-center gap-2 text-sm">
            <Checkbox
              id="sug-aprovar-cliente"
              checked={approveClient}
              onCheckedChange={(checked) => setApproveClient(checked === true)}
            />
            <Label htmlFor="sug-aprovar-cliente" className="cursor-pointer font-normal">
              Aprovar cadastro deste cliente
            </Label>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="sug-cli-nome"
              label="Razão social"
              value={client.name}
              onChange={(value) => updateClient('name', value)}
            />
            <Field
              id="sug-cli-cnpj"
              label="CNPJ"
              value={client.cnpj}
              inputMode="numeric"
              onChange={(value) => updateClient('cnpj', formatCnpjInput(value))}
              placeholder="00.000.000/0000-00"
            />
            <Field
              id="sug-cli-erp"
              label="Código ERP M8"
              value={client.erpCode}
              onChange={(value) => updateClient('erpCode', value)}
            />
            <div className="space-y-1.5">
              <Label htmlFor="sug-cli-segmento">Segmento</Label>
              <Select
                value={client.segment}
                onValueChange={(value) => updateClient('segment', value)}
              >
                <SelectTrigger id="sug-cli-segmento" className="w-full">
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
            </div>
            <Field
              id="sug-cli-cidade"
              label="Cidade"
              value={client.city}
              autoComplete="off"
              onChange={(value) => updateClient('city', value)}
            />
            <Field
              id="sug-cli-uf"
              label="UF"
              value={client.state}
              onChange={(value) => updateClient('state', value.toUpperCase().slice(0, 2))}
              placeholder="MT"
            />
            <Field
              id="sug-cli-contato"
              label="Contato"
              value={client.contact}
              autoComplete="off"
              onChange={(value) => updateClient('contact', value)}
            />
            <Field
              id="sug-cli-telefone"
              label="Telefone/WhatsApp"
              value={client.phone}
              type="tel"
              autoComplete="off"
              onChange={(value) => updateClient('phone', value)}
              placeholder="(00) 00000-0000"
            />
          </div>
        </fieldset>

        {/* Planta */}
        <fieldset className="space-y-3 rounded-md border bg-white/70 p-3">
          <legend className="flex items-center gap-2 px-1 text-sm font-semibold text-foreground">
            <MapPin className="size-4 text-[#4D7C0F]" aria-hidden="true" />
            Planta
          </legend>
          <div className="flex items-center gap-2 text-sm">
            <Checkbox
              id="sug-aprovar-planta"
              checked={approvePlant}
              disabled={!approveClient}
              onCheckedChange={(checked) => setApprovePlant(checked === true)}
            />
            <Label htmlFor="sug-aprovar-planta" className="cursor-pointer font-normal">
              Aprovar cadastro desta planta
            </Label>
          </div>
          {!approveClient && (
            <p className="text-xs text-amber-700">
              A planta pertence ao cliente: aprove o cadastro do cliente para poder aprovar a
              planta.
            </p>
          )}
          <div className="grid gap-3 sm:grid-cols-2">
            <Field
              id="sug-plt-nome"
              label="Nome da planta"
              value={plant.name}
              autoComplete="off"
              onChange={(value) => updatePlant('name', value)}
            />
            <Field
              id="sug-plt-endereco"
              label="Endereço"
              value={plant.address}
              autoComplete="off"
              onChange={(value) => updatePlant('address', value)}
            />
            <Field
              id="sug-plt-cidade"
              label="Cidade"
              value={plant.city}
              autoComplete="off"
              onChange={(value) => updatePlant('city', value)}
            />
            <Field
              id="sug-plt-uf"
              label="UF"
              value={plant.state}
              onChange={(value) => updatePlant('state', value.toUpperCase().slice(0, 2))}
              placeholder="MT"
            />
            <Field
              id="sug-plt-acesso"
              label="Horário de acesso"
              value={plant.accessHours}
              autoComplete="off"
              onChange={(value) => updatePlant('accessHours', value)}
              placeholder="Ex.: 07h às 17h"
            />
            <Field
              id="sug-plt-seguranca"
              label="Exigências de segurança"
              value={plant.securityRequirements}
              autoComplete="off"
              onChange={(value) => updatePlant('securityRequirements', value)}
              placeholder="Ex.: NR-10, integração de segurança"
            />
          </div>
        </fieldset>

        {error && (
          <p role="alert" className="text-sm font-medium text-destructive">
            {error}
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <Button type="button" disabled={saving} onClick={() => void handleApprove()}>
            {saving ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="size-4" aria-hidden="true" />
            )}
            Aprovar e usar na OS
          </Button>
          <Button type="button" variant="outline" disabled={saving} onClick={onDiscard}>
            <Undo2 className="size-4" aria-hidden="true" />
            Descartar sugestão
          </Button>
        </div>
      </CardContent>
    </Card>
  )
}

function Field({
  id,
  label,
  value,
  onChange,
  placeholder,
  type,
  inputMode,
  autoComplete,
}: {
  id: string
  label: string
  value: string
  onChange: (value: string) => void
  placeholder?: string
  type?: string
  inputMode?: 'numeric' | 'decimal' | 'tel'
  autoComplete?: string
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <Input
        id={id}
        type={type ?? 'text'}
        inputMode={inputMode}
        autoComplete={autoComplete}
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  )
}

/** Máscara simples de CNPJ a partir dos dígitos digitados/extraídos. */
function formatCnpjInput(value: string): string {
  const digits = value.replace(/\D/g, '').slice(0, 14)
  if (digits.length <= 2) return digits
  if (digits.length <= 5) return `${digits.slice(0, 2)}.${digits.slice(2)}`
  if (digits.length <= 8) return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5)}`
  if (digits.length <= 12)
    return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8)}`
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`
}
