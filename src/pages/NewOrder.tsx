import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { AlertTriangle, ArrowLeft, FilePlus2, Loader2 } from 'lucide-react'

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
import { SEGMENT_OPTIONS, clientService } from '@/services/clientService'
import { MODALITY_OPTIONS, AGREED_DEADLINE_MODALITIES } from '@/data/exampleData'
import type { ServiceModality } from '@/data/exampleData'
import { orderService, type ServiceType } from '@/services/orderService'
import { assetService, type Asset } from '@/services/assetService'
import { contractService } from '@/services/contractService'
import { useProfile } from '@/contexts/ProfileContext'
import { useToast } from '@/hooks/use-toast'

const SERVICE_TYPES: ServiceType[] = [
  'Instalação de Sensores',
  'Comissionamento de Automação',
  'Manutenção de Painel Elétrico',
  'Laudo Técnico',
  'Calibração',
]

const EMPTY_ERRORS = { client: '', type: '', description: '', modality: '' }

export default function NewOrder() {
  const navigate = useNavigate()
  const { user } = useProfile()
  const { toast } = useToast()

  const [clientSearch, setClientSearch] = useState('')
  const [applied, setApplied] = useState<SuggestedClientData | null>(null)
  const [type, setType] = useState<ServiceType | ''>('')
  const [modality, setModality] = useState<ServiceModality | ''>('')
  const [assetId, setAssetId] = useState('')
  const [proposalDeadline, setProposalDeadline] = useState('')
  const [contractId, setContractId] = useState('')
  const [description, setDescription] = useState('')
  const [value, setValue] = useState('')
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState(EMPTY_ERRORS)

  // Ativos do cliente/planta aprovados (para a modalidade Garantia).
  const clientAssets = useMemo<Asset[]>(() => {
    if (!applied) return []
    return assetService.listForClientSync({ plantId: applied.plantId, clientId: applied.clientId })
  }, [applied])

  const selectedAsset = clientAssets.find((asset) => asset.id === assetId)

  // Contratos ativos do cliente (para a modalidade Contrato de Serviço).
  const clientContracts = useMemo(() => {
    if (!applied) return []
    try {
      return contractService.listByClientSync(applied.clientId)
    } catch {
      return []
    }
  }, [applied])

  useEffect(() => {
    document.title = 'Nova ordem de serviço | Condutiva FSM'
  }, [])

  const isWarranty = modality === 'Garantia'
  const isContract = modality === 'Contrato de Serviço'
  const isAgreedDeadline =
    modality !== '' && AGREED_DEADLINE_MODALITIES.includes(modality as ServiceModality)

  const canSubmit = useMemo(
    () =>
      Boolean(
        applied &&
        type &&
        description.trim() &&
        modality &&
        (!isWarranty || assetId) &&
        (!isContract || contractId) &&
        (!isAgreedDeadline || proposalDeadline),
      ),
    [
      applied,
      type,
      description,
      modality,
      isWarranty,
      assetId,
      isContract,
      contractId,
      isAgreedDeadline,
      proposalDeadline,
    ],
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
    if (!modality) {
      next.modality = 'Informe a modalidade do atendimento.'
    } else if (isWarranty && !assetId) {
      next.modality = 'Na modalidade Garantia, vincule o ativo objeto do atendimento.'
    } else if (isContract && !contractId) {
      next.modality = 'Na modalidade Contrato de Serviço, selecione o contrato.'
    } else if (isAgreedDeadline && !proposalDeadline) {
      next.modality = 'Informe o prazo combinado com o cliente na proposta.'
    }
    setErrors(next)
    return !next.client && !next.type && !next.description && !next.modality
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
        modality: modality as ServiceModality,
        assetId: isWarranty ? assetId : undefined,
        proposalDeadline: isAgreedDeadline ? proposalDeadline : undefined,
        contractId: isContract ? contractId : undefined,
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
              <Label htmlFor="order-modality">Modalidade do atendimento</Label>
              <Select
                value={modality}
                onValueChange={(value) => {
                  setModality(value as ServiceModality)
                  setAssetId('')
                  setContractId('')
                  setProposalDeadline('')
                  setErrors((prev) => ({ ...prev, modality: '' }))
                }}
              >
                <SelectTrigger id="order-modality" aria-invalid={Boolean(errors.modality)}>
                  <SelectValue placeholder="Selecione a modalidade" />
                </SelectTrigger>
                <SelectContent>
                  {MODALITY_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              {errors.modality && (
                <p role="alert" className="text-sm font-medium text-destructive">
                  {errors.modality}
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                Em "Garantia" o custo é absorvido pela Condutiva; "Contrato de Serviço" aplica o SLA
                do contrato; nas demais o prazo é o combinado na proposta.
              </p>
            </div>

            {isWarranty && (
              <div className="space-y-1.5 rounded-md border border-amber-500/40 bg-amber-500/5 p-3">
                <Label htmlFor="order-asset">Ativo vinculado</Label>
                <Select value={assetId} onValueChange={(value) => setAssetId(value)}>
                  <SelectTrigger id="order-asset">
                    <SelectValue placeholder="Selecione o ativo do cliente/planta" />
                  </SelectTrigger>
                  <SelectContent>
                    {clientAssets.map((asset) => (
                      <SelectItem key={asset.id} value={asset.id}>
                        {asset.type} {asset.model} ({asset.serialNumber})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {selectedAsset?.warrantyUntil && (
                  <p className="flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400">
                    <AlertTriangle className="size-3.5" aria-hidden="true" />
                    Fim da garantia do ativo:{' '}
                    {selectedAsset.warrantyUntil.split('-').reverse().join('/')}
                  </p>
                )}
                <p className="text-xs text-muted-foreground">
                  Atendimento em garantia: custo absorvido pela Condutiva.
                </p>
              </div>
            )}

            {isAgreedDeadline && (
              <div className="space-y-1.5">
                <Label htmlFor="order-proposal-deadline">
                  Prazo combinado com o cliente na proposta
                </Label>
                <Input
                  id="order-proposal-deadline"
                  type="date"
                  value={proposalDeadline}
                  onChange={(e) => setProposalDeadline(e.target.value)}
                />
                <p className="text-xs text-muted-foreground">
                  Modalidade avulsa: vale o prazo da proposta — não há SLA contratual.
                </p>
              </div>
            )}

            {isContract && (
              <div className="space-y-1.5 rounded-md border border-primary/40 bg-primary/5 p-3">
                <Label htmlFor="order-contract">Contrato de serviço</Label>
                <Select value={contractId} onValueChange={(value) => setContractId(value)}>
                  <SelectTrigger id="order-contract">
                    <SelectValue
                      placeholder={
                        clientContracts.length > 0
                          ? 'Selecione o contrato do cliente'
                          : 'Nenhum contrato ativo para este cliente'
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {clientContracts.map((contract) => (
                      <SelectItem key={contract.id} value={contract.id}>
                        Vigência {contract.startsAt.split('-').reverse().join('/')} a{' '}
                        {contract.endsAt.split('-').reverse().join('/')}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                {contractId && (
                  <div className="space-y-1 pt-1">
                    <p className="text-xs font-medium text-foreground">SLA por prioridade:</p>
                    <ul className="space-y-0.5 text-xs text-muted-foreground">
                      {(
                        clientContracts.find((contract) => contract.id === contractId)?.sla ?? []
                      ).map((sla) => (
                        <li key={sla.priority}>
                          {sla.priority}: resposta em {sla.firstResponseHours}h úteis · solução em{' '}
                          {sla.resolutionHours}h úteis
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            )}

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
