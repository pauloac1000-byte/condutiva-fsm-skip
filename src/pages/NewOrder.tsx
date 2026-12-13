import { useEffect, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import { ArrowLeft, CheckCircle2, FilePlus2, Loader2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { clientService } from '@/services/clientService'
import { OrderClientAutocomplete, type SuggestedClientData } from '@/pages/OrderClientAutocomplete'
import { SuggestedRegistrationPanel } from '@/pages/OrderSuggestedRegistration'
import { ServiceFieldsCard } from '@/pages/NewOrderServiceFields'
import { orderService } from '@/services/orderService'
import type { ImportedOrderDraft } from '@/services/orderImportService'
import { AGREED_DEADLINE_MODALITIES } from '@/services/domainTypes'
import type {
  OrderOrigin,
  Priority,
  ReportActivityType,
  ServiceModality,
  ServiceType,
} from '@/services/domainTypes'
import { useProfile } from '@/contexts/ProfileContext'
import { useToast } from '@/hooks/use-toast'

const EMPTY_ERRORS = {
  client: '',
  type: '',
  description: '',
  modality: '',
  activities: '',
}

export default function NewOrder() {
  const navigate = useNavigate()
  const location = useLocation()
  const { user } = useProfile()
  const { toast } = useToast()

  const [clientSearch, setClientSearch] = useState('')
  const [applied, setApplied] = useState<SuggestedClientData | null>(null)
  const [type, setType] = useState<ServiceType | ''>('')
  const [modality, setModality] = useState<ServiceModality | ''>('')
  const [assetId, setAssetId] = useState('')
  const [proposalDeadline, setProposalDeadline] = useState('')
  const [contractId, setContractId] = useState('')
  const [activities, setActivities] = useState<ReportActivityType[]>([])
  const [product, setProduct] = useState('')
  const [priority, setPriority] = useState<Priority>('Média')
  const [origin, setOrigin] = useState<OrderOrigin>('E-mail')
  const [warrantyDeadline, setWarrantyDeadline] = useState('')
  const [description, setDescription] = useState('')
  const [value, setValue] = useState('')
  const [orderNumber, setOrderNumber] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [saving, setSaving] = useState(false)
  const [errors, setErrors] = useState(EMPTY_ERRORS)
  const [pendingRegistration, setPendingRegistration] =
    useState<ImportedOrderDraft['suggestedRegistration']>()

  // Pré-preenche o formulário com o rascunho aprovado no diálogo "Importar OS"
  // (nunca grava nada: o operador revisa antes de gravar pela camada de serviços).
  useEffect(() => {
    const draft = (location.state as { draft?: ImportedOrderDraft } | null)?.draft
    if (!draft) return
    if (draft.appliedClient) {
      setApplied(draft.appliedClient)
      setClientSearch(draft.appliedClient.clientName)
      setPendingRegistration(undefined)
    }
    if (draft.suggestedRegistration) {
      setPendingRegistration(draft.suggestedRegistration)
      setClientSearch(draft.suggestedRegistration.client.name)
    }
    if (draft.description) setDescription(draft.description)
    if (draft.priority) setPriority(draft.priority)
    if (draft.activities.length > 0) setActivities(draft.activities)
    if (draft.deadline) setProposalDeadline(draft.deadline)
    if (draft.orderNumber) setOrderNumber(draft.orderNumber)
    navigate('/ordens/nova', { replace: true })
  }, [location.state, navigate])

  useEffect(() => {
    document.title = 'Nova ordem de serviço | Condutiva FSM'
  }, [])

  const isWarranty = modality === 'Garantia'
  const isContract = modality === 'Contrato de Serviço'
  const isAgreedDeadline =
    modality !== '' && AGREED_DEADLINE_MODALITIES.includes(modality as ServiceModality)

  const canSubmit = Boolean(
    (applied || pendingRegistration) &&
    type &&
    description.trim() &&
    modality &&
    activities.length > 0 &&
    (!activities.includes('calibração') || product.trim()) &&
    (!isWarranty || assetId) &&
    (!isContract || contractId) &&
    (!isAgreedDeadline || proposalDeadline),
  )

  function handleApply(data: SuggestedClientData) {
    setApplied(data)
    setClientSearch(data.clientName)
    setErrors((prev) => ({ ...prev, client: '' }))
  }

  function handleClearApplied() {
    setApplied(null)
  }

  function handleModalityChange(next: ServiceModality) {
    setModality(next)
    setAssetId('')
    setContractId('')
    if (next === 'Garantia' && !warrantyDeadline) {
      setWarrantyDeadline(orderService.garantiaDefaultDeadline())
    }
    setErrors((prev) => ({ ...prev, modality: '' }))
  }

  function toggleActivity(activity: ReportActivityType) {
    setActivities((prev) =>
      prev.includes(activity) ? prev.filter((item) => item !== activity) : [...prev, activity],
    )
    setErrors((prev) => ({ ...prev, activities: '' }))
  }

  function validate(): boolean {
    const next = { ...EMPTY_ERRORS }
    if (!applied && !pendingRegistration) {
      next.client =
        'Busque o cliente no cadastro e aprove os dados sugeridos — ou aprove o cadastro ' +
        'extraído do PDF — antes de gravar a OS.'
    }
    if (!type) next.type = 'Informe o tipo de serviço.'
    if (!description.trim()) next.description = 'Informe a descrição do serviço.'
    if (!modality) {
      next.modality = 'Informe a modalidade do atendimento.'
    } else if (isWarranty && !assetId) {
      next.modality = 'Na modalidade Garantia, vincule o ativo objeto do atendimento.'
    } else if (isWarranty && !warrantyDeadline) {
      next.modality = 'Informe o prazo de garantia (fim).'
    } else if (isContract && !contractId) {
      next.modality = 'Na modalidade Contrato de Serviço, selecione o contrato.'
    } else if (isAgreedDeadline && !proposalDeadline) {
      next.modality = 'Informe o prazo combinado com o cliente na proposta.'
    }
    if (activities.length === 0) {
      next.activities = 'Selecione ao menos uma atividade a executar.'
    } else if (activities.includes('calibração') && !product.trim()) {
      next.activities =
        'Informe o produto calibrado quando alguma atividade é calibração (ex.: milho).'
    }
    setErrors(next)
    return Object.values(next).every((message) => message === '')
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (saving) return
    if (!validate()) return
    if (!applied && !pendingRegistration) return
    setSaving(true)
    try {
      const numericValue = value.trim() ? Number(value.replace(',', '.')) : undefined
      // Cliente do PDF ainda sem cadastro: grava cliente e planta (já
      // revisados no painel abaixo) e aplica os dados criados à OS.
      let approvedClient = applied
      if (!approvedClient && pendingRegistration) {
        const client = await clientService.create({
          ...pendingRegistration.client,
          erpCode: pendingRegistration.client.erpCode ?? '',
          segment: pendingRegistration.client.segment ?? 'Outros',
        })
        const plant = await clientService.createPlant({
          ...pendingRegistration.plant,
          clientId: client.id,
          accessHours: pendingRegistration.plant.accessHours ?? '',
          securityRequirements: pendingRegistration.plant.securityRequirements ?? '',
        })
        approvedClient = {
          clientId: client.id,
          clientName: client.name,
          cnpj: client.cnpj,
          erpCode: client.erpCode,
          segment: client.segment,
          contact: client.contact,
          phone: client.phone,
          plantId: plant.id,
          plantName: plant.name,
          plantAddress: plant.address,
          plantCity: plant.city,
          plantState: plant.state,
          accessHours: plant.accessHours,
          securityRequirements: plant.securityRequirements,
        }
      }
      const order = await orderService.createManual({
        orderNumber: orderNumber.trim() || undefined,
        type: type as ServiceType,
        description: description.trim(),
        value: Number.isFinite(numericValue) ? numericValue : undefined,
        modality: modality as ServiceModality,
        assetId: isWarranty ? assetId : undefined,
        proposalDeadline: isAgreedDeadline ? proposalDeadline : undefined,
        warrantyDeadline: isWarranty ? warrantyDeadline : undefined,
        contractId: isContract ? contractId : undefined,
        activities,
        product: product.trim() || undefined,
        priority,
        origin,
        approvedClient: approvedClient!,
      })
      toast({
        title: `Ordem ${order.id} criada com os dados do cliente aprovados.`,
      })
      navigate('/ordens')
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
          <Link to="/ordens">
            <ArrowLeft className="size-4" aria-hidden="true" />
            Voltar para as ordens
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

        {pendingRegistration && !applied && (
          <SuggestedRegistrationPanel
            registration={pendingRegistration}
            onApproved={(data) => {
              setApplied(data)
              setClientSearch(data.clientName)
              setPendingRegistration(undefined)
            }}
            onDiscard={() => setPendingRegistration(undefined)}
          />
        )}

        <ServiceFieldsCard
          applied={applied}
          type={type}
          typeError={errors.type}
          onTypeChange={(next) => {
            setType(next)
            setErrors((prev) => ({ ...prev, type: '' }))
          }}
          modality={modality}
          modalityError={errors.modality}
          onModalityChange={handleModalityChange}
          assetId={assetId}
          onAssetChange={setAssetId}
          contractId={contractId}
          onContractChange={setContractId}
          warrantyDeadline={warrantyDeadline}
          onWarrantyDeadlineChange={setWarrantyDeadline}
          proposalDeadline={proposalDeadline}
          onProposalDeadlineChange={setProposalDeadline}
          activities={activities}
          onToggleActivity={toggleActivity}
          activityError={errors.activities}
          product={product}
          onProductChange={(next) => {
            setProduct(next)
            setErrors((prev) => ({ ...prev, activities: '' }))
          }}
          priority={priority}
          onPriorityChange={setPriority}
          origin={origin}
          onOriginChange={setOrigin}
          description={description}
          onDescriptionChange={(next) => {
            setDescription(next)
            if (next.trim()) setErrors((prev) => ({ ...prev, description: '' }))
          }}
          descriptionError={errors.description}
        />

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

        <div className="space-y-1.5">
          <Label htmlFor="order-number">Número da OS</Label>
          <Input
            id="order-number"
            value={orderNumber}
            onChange={(e) => setOrderNumber(e.target.value)}
            placeholder="OS 3060"
          />
          <p className="text-xs text-muted-foreground">
            Preenchido automaticamente pelo PDF importado, no formato “OS xxxx”. Editável — corrija
            se a extração falhar ou vier errada.
          </p>
        </div>

        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button type="button" variant="outline" onClick={() => navigate(-1)}>
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={!canSubmit || saving}
            onClick={() => setConfirmOpen(true)}
          >
            <CheckCircle2 className="size-4" aria-hidden="true" />
            Conferir e aprovar
          </Button>
        </div>
      </form>

      <AlertDialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Aprovar a criação da OS?</AlertDialogTitle>
            <AlertDialogDescription asChild>
              <div className="space-y-2">
                <p>
                  Revise os dados abaixo. Nada é gravado até você clicar em{' '}
                  <strong>Aprovar e criar OS</strong>.
                </p>
                <ul className="list-disc space-y-1 pl-5 text-sm">
                  <li>
                    Número: <strong>{orderNumber.trim() || '—'}</strong>
                  </li>
                  <li>
                    Cliente:{' '}
                    <strong>
                      {applied?.clientName || pendingRegistration?.client.name || '—'}
                    </strong>
                  </li>
                  <li>
                    Planta:{' '}
                    <strong>{applied?.plantName || pendingRegistration?.plant.name || '—'}</strong>
                  </li>
                  <li>
                    Tipo: <strong>{type || '—'}</strong> · Modalidade:{' '}
                    <strong>{modality || '—'}</strong>
                  </li>
                  <li>
                    Atividades: <strong>{activities.join(', ') || '—'}</strong>
                  </li>
                </ul>
              </div>
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar e revisar</AlertDialogCancel>
            <AlertDialogAction
              disabled={saving}
              onClick={(event) => {
                event.preventDefault()
                void handleSubmit(
                  new Event('submit', { cancelable: true }) as unknown as React.FormEvent,
                )
              }}
            >
              {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
              Aprovar e criar OS
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
