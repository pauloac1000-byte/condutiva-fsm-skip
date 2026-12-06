import { useMemo } from 'react'
import { CalendarClock, Hash } from 'lucide-react'

import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { orderService } from '@/services/orderService'
import { contractService } from '@/services/contractService'
import { assetService, type Asset } from '@/services/assetService'
import {
  AGREED_DEADLINE_MODALITIES,
  MODALITY_OPTIONS,
  ORDER_ORIGIN_OPTIONS,
  PRIORITY_OPTIONS,
  REPORT_ACTIVITY_TYPES,
  priorityLabel,
} from '@/data/exampleData'
import type {
  OrderOrigin,
  Priority,
  ReportActivityType,
  ServiceModality,
  ServiceType,
} from '@/data/exampleData'
import { cn } from '@/lib/utils'
import { formatDate } from '@/components/dashboard/DashboardPrimitives'

/** Os 5 tipos de serviço fixos (união ServiceType), na ordem exibida. */
const SERVICE_TYPE_OPTIONS: ServiceType[] = [
  'Instalação de Sensores',
  'Comissionamento de Automação',
  'Manutenção de Painel Elétrico',
  'Laudo Técnico',
  'Calibração',
]

interface ServiceFieldsCardProps {
  /** Cliente aprovado no painel de revisão — usado para listar contratos e ativos. */
  applied: { clientId: string } | null
  type: ServiceType | ''
  typeError: string
  onTypeChange: (next: ServiceType) => void
  modality: ServiceModality | ''
  modalityError: string
  onModalityChange: (next: ServiceModality) => void
  assetId: string
  onAssetChange: (next: string) => void
  contractId: string
  onContractChange: (next: string) => void
  warrantyDeadline: string
  onWarrantyDeadlineChange: (next: string) => void
  proposalDeadline: string
  onProposalDeadlineChange: (next: string) => void
  activities: ReportActivityType[]
  onToggleActivity: (next: ReportActivityType) => void
  activityError: string
  product: string
  onProductChange: (next: string) => void
  priority: Priority
  onPriorityChange: (next: Priority) => void
  origin: OrderOrigin
  onOriginChange: (next: OrderOrigin) => void
  description: string
  onDescriptionChange: (next: string) => void
  descriptionError: string
}

export function ServiceFieldsCard(props: ServiceFieldsCardProps) {
  const {
    applied,
    type,
    typeError,
    onTypeChange,
    modality,
    modalityError,
    onModalityChange,
    assetId,
    onAssetChange,
    contractId,
    onContractChange,
    warrantyDeadline,
    onWarrantyDeadlineChange,
    proposalDeadline,
    onProposalDeadlineChange,
    activities,
    onToggleActivity,
    activityError,
    product,
    onProductChange,
    priority,
    onPriorityChange,
    origin,
    onOriginChange,
    description,
    onDescriptionChange,
    descriptionError,
  } = props

  const clientId = applied?.clientId
  const isWarranty = modality === 'Garantia'
  const isContract = modality === 'Contrato de Serviço'
  const isAgreedDeadline =
    modality !== '' && AGREED_DEADLINE_MODALITIES.includes(modality as ServiceModality)

  const assets: Asset[] = useMemo(
    () => (clientId ? assetService.listForClientSync({ clientId }) : []),
    [clientId],
  )
  const contracts = useMemo(
    () => (clientId ? contractService.listByClientSync(clientId) : []),
    [clientId],
  )

  /** Próximo número da OS (pré-visualização, não grava nada). */
  const nextNumber = useMemo(() => orderService.peekNextNumber(), [])

  /** Prazo calculado conforme a modalidade escolhida. */
  const deadlinePreview = useMemo(() => {
    if (!modality) return undefined
    if (isWarranty) {
      const date = warrantyDeadline || orderService.garantiaDefaultDeadline()
      return {
        value: date,
        basis: `fim da garantia (padrão: ${orderService.garantiaDeadlineDays()} dias)`,
      }
    }
    if (isContract) {
      const contract = contractId ? contractService.getByIdSync(contractId) : undefined
      const sla = contract?.sla.find((entry) => entry.priority === priority)
      if (contract && sla) {
        const date = new Date()
        date.setHours(12, 0, 0, 0)
        date.setDate(date.getDate() + Math.ceil(sla.resolutionHours / 24))
        const iso = [
          date.getFullYear(),
          String(date.getMonth() + 1).padStart(2, '0'),
          String(date.getDate()).padStart(2, '0'),
        ].join('-')
        return {
          value: iso,
          basis: `SLA do contrato — solução em ${sla.resolutionHours}h úteis`,
        }
      }
      return undefined
    }
    if (isAgreedDeadline && proposalDeadline) {
      return { value: proposalDeadline, basis: 'data combinada com o cliente na proposta' }
    }
    return undefined
  }, [
    modality,
    isWarranty,
    isContract,
    isAgreedDeadline,
    warrantyDeadline,
    contractId,
    proposalDeadline,
    priority,
  ])

  return (
    <div className="space-y-5">
      <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/40 p-3">
        <Hash className="mt-0.5 size-4 text-muted-foreground" aria-hidden="true" />
        <p className="text-sm text-foreground">
          <span className="font-semibold">Número da OS:</span>{' '}
          <span className="font-mono">{nextNumber}</span>{' '}
          <span className="text-xs text-muted-foreground">(gerado automaticamente ao gravar)</span>
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="order-type">Tipo de serviço</Label>
          <Select
            value={type || undefined}
            onValueChange={(next) => onTypeChange(next as ServiceType)}
          >
            <SelectTrigger id="order-type" aria-invalid={Boolean(typeError)}>
              <SelectValue placeholder="Selecione o tipo…" />
            </SelectTrigger>
            <SelectContent>
              {SERVICE_TYPE_OPTIONS.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {typeError && (
            <p role="alert" className="text-sm text-destructive">
              {typeError}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="order-origin">Origem</Label>
          <Select value={origin} onValueChange={(next) => onOriginChange(next as OrderOrigin)}>
            <SelectTrigger id="order-origin">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {ORDER_ORIGIN_OPTIONS.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="space-y-1.5">
          <Label htmlFor="order-modality">Modalidade</Label>
          <Select
            value={modality || undefined}
            onValueChange={(next) => onModalityChange(next as ServiceModality)}
          >
            <SelectTrigger id="order-modality" aria-invalid={Boolean(modalityError)}>
              <SelectValue placeholder="Selecione a modalidade…" />
            </SelectTrigger>
            <SelectContent>
              {MODALITY_OPTIONS.map((option) => (
                <SelectItem key={option} value={option}>
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {modalityError && (
            <p role="alert" className="text-sm text-destructive">
              {modalityError}
            </p>
          )}
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="order-priority">Prioridade</Label>
          <Select value={priority} onValueChange={(next) => onPriorityChange(next as Priority)}>
            <SelectTrigger id="order-priority">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {PRIORITY_OPTIONS.map((option) => (
                <SelectItem key={option.value} value={option.value}>
                  {option.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <p className="text-xs text-muted-foreground">
            “Parada de produção” é a prioridade crítica.
          </p>
        </div>
      </div>

      <fieldset className="space-y-1.5">
        <legend className="text-sm font-medium text-foreground">Atividades a executar</legend>
        <div className="flex flex-wrap gap-2">
          {REPORT_ACTIVITY_TYPES.map((activity) => {
            const selected = activities.includes(activity)
            return (
              <button
                key={activity}
                type="button"
                aria-pressed={selected}
                onClick={() => onToggleActivity(activity)}
                className={cn(
                  'rounded-full border px-3 py-1 text-sm capitalize transition-colors motion-reduce:transition-none',
                  selected
                    ? 'border-[#B9D232] bg-[#B9D232]/20 font-medium text-foreground'
                    : 'border-border bg-background text-muted-foreground hover:bg-muted',
                )}
              >
                {activity}
              </button>
            )
          })}
        </div>
        {activityError && (
          <p role="alert" className="text-sm text-destructive">
            {activityError}
          </p>
        )}
      </fieldset>

      {activities.includes('calibração') && (
        <div className="space-y-1.5">
          <Label htmlFor="order-product">Produto calibrado</Label>
          <Input
            id="order-product"
            value={product}
            onChange={(event) => onProductChange(event.target.value)}
            placeholder="Ex.: milho, soja, café…"
            autoComplete="off"
          />
        </div>
      )}

      {isWarranty && (
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="order-asset">Ativo em garantia</Label>
            <Select value={assetId || undefined} onValueChange={onAssetChange}>
              <SelectTrigger id="order-asset">
                <SelectValue placeholder="Selecione o ativo…" />
              </SelectTrigger>
              <SelectContent>
                {assets.map((asset) => (
                  <SelectItem key={asset.id} value={asset.id}>
                    {asset.type} — {asset.serialNumber}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {assets.length === 0 && (
              <p className="text-xs text-muted-foreground">
                Nenhum ativo deste cliente no cadastro.
              </p>
            )}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="order-warranty-deadline">Prazo de garantia (fim)</Label>
            <Input
              id="order-warranty-deadline"
              type="date"
              value={warrantyDeadline}
              onChange={(event) => onWarrantyDeadlineChange(event.target.value)}
            />
            <p className="text-xs text-muted-foreground">
              Pré-preenchido com o padrão de {orderService.garantiaDeadlineDays()} dias — ajustável.
            </p>
          </div>
        </div>
      )}

      {isContract && (
        <div className="space-y-1.5">
          <Label htmlFor="order-contract">Contrato de serviço ativo</Label>
          <Select value={contractId || undefined} onValueChange={onContractChange}>
            <SelectTrigger id="order-contract">
              <SelectValue placeholder="Selecione o contrato…" />
            </SelectTrigger>
            <SelectContent>
              {contracts.map((contract) => (
                <SelectItem key={contract.id} value={contract.id}>
                  Vigência {formatDate(contract.startsAt)} a {formatDate(contract.endsAt)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {contracts.length === 0 && (
            <p className="text-xs text-muted-foreground">
              Nenhum contrato ativo para este cliente — cadastre em Contratos.
            </p>
          )}
        </div>
      )}

      {isAgreedDeadline && (
        <div className="space-y-1.5">
          <Label htmlFor="order-proposal-deadline">Prazo combinado (proposta)</Label>
          <Input
            id="order-proposal-deadline"
            type="date"
            value={proposalDeadline}
            onChange={(event) => onProposalDeadlineChange(event.target.value)}
          />
          <p className="text-xs text-muted-foreground">
            Modalidade avulsa: o prazo é o combinado com o cliente, sem SLA contratual.
          </p>
        </div>
      )}

      <div
        className="flex items-start gap-2 rounded-lg border border-[#B9D232]/40 bg-[#B9D232]/[0.08] p-3"
        role="status"
      >
        <CalendarClock className="mt-0.5 size-4 shrink-0 text-[#4C5B0A]" aria-hidden="true" />
        <p className="text-sm text-foreground">
          {deadlinePreview ? (
            <>
              <span className="font-semibold">Prazo calculado:</span>{' '}
              {formatDate(deadlinePreview.value)}{' '}
              <span className="text-xs text-muted-foreground">({deadlinePreview.basis})</span>
            </>
          ) : isContract ? (
            'Selecione o contrato para ver o SLA aplicado à prioridade.'
          ) : isAgreedDeadline ? (
            'Informe o prazo combinado com o cliente.'
          ) : (
            'Escolha a modalidade para ver o prazo calculado.'
          )}
        </p>
      </div>

      <div className="space-y-1.5">
        <Label htmlFor="order-description">Descrição do serviço</Label>
        <textarea
          id="order-description"
          value={description}
          onChange={(event) => onDescriptionChange(event.target.value)}
          rows={4}
          aria-invalid={Boolean(descriptionError)}
          className="w-full rounded-md border border-input bg-transparent px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          placeholder="Objetivo e abrangência do atendimento…"
        />
        {descriptionError && (
          <p role="alert" className="text-sm text-destructive">
            {descriptionError}
          </p>
        )}
      </div>

      {priority === 'Crítica' && (
        <p className="text-xs font-medium text-[#B32222]" role="note">
          Prioridade “{priorityLabel(priority)}”: trate como parada de produção.
        </p>
      )}
    </div>
  )
}
