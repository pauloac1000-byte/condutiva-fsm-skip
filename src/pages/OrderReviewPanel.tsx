/**
 * Painel de Conferência da OS (Líder Técnico / Gestor), usado dentro do
 * OrderDetailDialog quando a OS está em conferência: relatório de serviço,
 * laudos de calibração e aceite do cliente lado a lado, com ação de validar
 * ou devolver cada entregável (motivo obrigatório). As regras ficam na camada
 * de serviços: validar/devolver delegam ao orderDeliverablesService e o
 * fechamento automático + registro de envio são do reviewService.
 */
import { useState } from 'react'
import { AlertTriangle, Check, Loader2, Send, Undo2 } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { EmptyState, StatusBadge, formatDateTime } from '@/components/dashboard/DashboardPrimitives'
import { deliverableItemsFor, orderNeedsCalibration } from '@/services/orderDeliverables'
import { reviewService } from '@/services/reviewService'
import type { ServiceOrder } from '@/services/orderService'

const STATUS_STYLES: Record<string, string> = {
  Pendente: 'bg-[#6B6B6B]/10 text-[#4F4F4F]',
  Anexado: 'bg-[#00838F]/10 text-[#00646E]',
  Validado: 'bg-[#2E7D32]/10 text-[#2E7D32]',
  Devolvido: 'bg-[#C62828]/10 text-[#B32222]',
}

function StatusChip({ status }: { status: string }) {
  return (
    <span
      className={`inline-block whitespace-nowrap rounded-full px-2.5 py-0.5 text-xs font-semibold ${STATUS_STYLES[status] ?? 'bg-muted text-muted-foreground'}`}
    >
      {status}
    </span>
  )
}

/** Card de um documento em conferência (relatório, laudo ou aceite). */
function ReviewCard({
  title,
  subtitle,
  detail,
  status,
  statusLabel,
  meta,
  warning,
  busy,
  canDecide,
  onValidate,
  onReturn,
}: {
  title: string
  subtitle?: string
  detail?: string
  status: 'ok' | 'missing' | 'pending' | 'devolvido'
  statusLabel: string
  meta?: string
  warning?: string
  busy: boolean
  canDecide: boolean
  onValidate?: () => void
  onReturn?: () => void
}) {
  return (
    <li className="flex flex-col rounded-xl border border-border bg-card p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground">{title}</p>
          {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
          {detail && <p className="mt-0.5 text-xs text-muted-foreground">{detail}</p>}
          {meta && <p className="mt-1 text-xs text-muted-foreground">{meta}</p>}
        </div>
        <StatusChip status={statusLabel} />
      </div>
      {warning && (
        <p
          role="alert"
          className="mt-2 rounded-lg border border-[#C62828]/30 bg-[#C62828]/[0.08] px-2 py-1.5 text-xs font-semibold text-[#B32222]"
        >
          <AlertTriangle className="mr-1 inline size-3.5 align-[-2px]" aria-hidden="true" />
          {warning}
        </p>
      )}
      {canDecide && onValidate && onReturn && (
        <div className="mt-3 flex gap-2">
          <Button type="button" size="sm" disabled={busy} onClick={onValidate}>
            {busy ? (
              <Loader2 className="mr-1 size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Check className="mr-1 size-4" aria-hidden="true" />
            )}
            Validar
          </Button>
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={onReturn}>
            <Undo2 className="mr-1 size-4" aria-hidden="true" />
            Devolver
          </Button>
        </div>
      )}
    </li>
  )
}

export function ReviewPanel({
  order,
  busy,
  onValidate,
  onReturn,
  onRequestAssessment,
  onGiveAssessment,
}: {
  order: ServiceOrder
  busy: boolean
  onValidate: (itemId: string) => void
  onReturn: (itemId: string, reason: string) => void
  onRequestAssessment: () => void
  onGiveAssessment: (decision: 'aval' | 'ressalva', comment?: string) => void
}) {
  const items = deliverableItemsFor(order)
  const allValidated = items.length > 0 && items.every((item) => item.status === 'Validado')
  // Selo "Validada": conferência encerrada pelo Gestor/Líder.
  const validated = order.status === 'Concluída' && order.validationPending === false
  const needsCalibration = orderNeedsCalibration(order)
  const emailAcceptance = (order.acceptanceHistory ?? []).find((item) => item.method === 'email')
  const signatureAcceptance = (order.acceptanceHistory ?? [])
    .filter((item) => item.method === 'assinatura')
    .at(-1)
  const assessment = order.review?.managerReview

  return (
    <div className="rounded-xl border border-border bg-muted/25 p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h4 className="text-sm font-bold uppercase tracking-wide text-muted-foreground">
          Conferência — relatório, laudos e aceite lado a lado
        </h4>
        <div className="flex items-center gap-2">
          {validated && (
            <span className="inline-flex items-center gap-1 rounded-full bg-[#2E7D32]/10 px-2.5 py-0.5 text-xs font-bold text-[#2E7D32]">
              <Check className="size-3.5" aria-hidden="true" />
              Validada
            </span>
          )}
          <StatusBadge status={order.status} />
        </div>
      </div>

      <div className="mt-3 grid gap-3 lg:grid-cols-2">
        {/* Relatório de serviço */}
        <ReviewCard
          title="Relatório de serviço"
          subtitle={
            order.serviceReport
              ? `${order.serviceReport.number} · ${order.serviceReport.title}`
              : 'Nenhum relatório registrado nesta OS.'
          }
          detail={
            order.serviceReport
              ? `Origem: ${order.serviceReport.source === 'plantec' ? 'importado (Plantec)' : 'gerado pela OS'}`
              : undefined
          }
          status={order.serviceReport ? 'ok' : 'missing'}
          statusLabel={order.serviceReport?.status ?? 'Pendente'}
          meta={
            order.serviceReport?.confirmedAt
              ? `Confirmado por ${order.serviceReport.confirmedBy} em ${formatDateTime(order.serviceReport.confirmedAt)}`
              : undefined
          }
          warning={order.serviceReport?.returnReason}
          busy={busy}
          canDecide={false}
        />

        {/* Laudos de calibração (um por sensor calibrado) */}
        {needsCalibration &&
          items
            .filter((item) => item.id.startsWith('laudo:'))
            .map((item) => {
              const report = (order.calibrationReports ?? []).find(
                (record) => record.sensorId === item.id,
              )
              return (
                <ReviewCard
                  key={item.id}
                  title={item.label}
                  subtitle={
                    report
                      ? `${report.title} · ${report.probeKind === 'concreto' ? `Sonda de concreto (${report.probeTarget ?? '—'})` : 'Sonda de produto'}`
                      : 'Nenhum laudo anexado para este sensor.'
                  }
                  detail={
                    report
                      ? `Empresa: ${report.companyName} · Unidade: ${report.unitName}`
                      : undefined
                  }
                  meta={
                    report?.warnings?.length
                      ? `Divergências: ${report.warnings.join('; ')}`
                      : undefined
                  }
                  status={report ? 'ok' : 'missing'}
                  statusLabel={report?.status ?? 'Pendente'}
                  warning={report?.returnReason}
                  busy={busy}
                  canDecide={false}
                />
              )
            })}

        {/* Aceite do cliente (assinatura ou e-mail — e-mail é RISCO MAIOR) */}
        <ReviewCard
          title="Aceite do cliente"
          subtitle={
            emailAcceptance
              ? `Aceite por e-mail — ${emailAcceptance.recipientEmail ?? 'destinatário não informado'}`
              : signatureAcceptance
                ? `Assinado por ${signatureAcceptance.signerName ?? 'cliente'} (${signatureAcceptance.signerRole ?? '—'})`
                : 'Nenhum aceite registrado nesta OS.'
          }
          detail={emailAcceptance?.emailReason}
          meta={
            signatureAcceptance
              ? `Registrado em ${formatDateTime(signatureAcceptance.timestamp)} · ${signatureAcceptance.locationText}`
              : emailAcceptance
                ? `Solicitado em ${formatDateTime(emailAcceptance.timestamp)}`
                : undefined
          }
          status={emailAcceptance || signatureAcceptance ? 'ok' : 'missing'}
          statusLabel={
            emailAcceptance?.emailApproval ?? (signatureAcceptance ? 'Aprovado' : 'Pendente')
          }
          warning={
            emailAcceptance
              ? emailAcceptance.emailApproval === 'pendente'
                ? 'RISCO MAIOR: aceite por e-mail aguardando aprovação do Líder.'
                : 'RISCO MAIOR: aceite colhido por e-mail (aprovação do Líder registrada no aceite).'
              : undefined
          }
          busy={busy}
          canDecide={false}
        />
      </div>

      {/* Entregáveis: validar ou devolver com motivo OBRIGATÓRIO. */}
      <div className="mt-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Entregáveis da conferência
        </p>
        {items.length === 0 ? (
          <EmptyState
            title="Nenhum entregável exigido"
            description="Esta OS não tem entregáveis no quadro."
          />
        ) : (
          <ul className="mt-2 space-y-2" role="list">
            {items.map((item) => (
              <ReviewDeliverableRow
                key={item.id}
                item={item}
                busy={busy}
                canDecide={item.status === 'Anexado' || item.status === 'Devolvido'}
                onValidate={() => onValidate(item.id)}
                onReturn={(reason) => onReturn(item.id, reason)}
              />
            ))}
          </ul>
        )}
      </div>

      {allValidated && (
        <p
          role="status"
          className="mt-3 rounded-lg border border-[#2E7D32]/30 bg-[#2E7D32]/[0.08] px-3 py-2 text-sm font-semibold text-[#2E7D32]"
        >
          <Check className="mr-1 inline size-4 align-[-3px]" aria-hidden="true" />
          Todos os entregáveis validados: a OS foi concluída e o envio do relatório, dos laudos e do
          aceite ao contato da planta foi registrado no histórico.
        </p>
      )}

      {/* Aval do Gestor: OPCIONAL, não bloqueia a conferência. */}
      <div className="mt-4 rounded-lg border border-border bg-card p-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
          Aval do Gestor (opcional)
        </p>
        {assessment ? (
          <p className="mt-1 text-xs text-muted-foreground">
            Pedido por {assessment.requestedBy} em {formatDateTime(assessment.requestedAt)}
            {assessment.givenAt &&
              ` · ${assessment.givenBy} registrou: ${assessment.comment ?? 'sem comentários'}`}
          </p>
        ) : (
          <p className="mt-1 text-xs text-muted-foreground">
            Compartilhe a conferência com o Gestor e peça o aval — não é obrigatório para concluir.
          </p>
        )}
        <div className="mt-2 flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={onRequestAssessment}
          >
            <Send className="mr-1 size-4" aria-hidden="true" />
            Compartilhar e pedir aval
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => onGiveAssessment('aval')}
          >
            Dar aval
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => {
              const comment = window.prompt('Descreva a ressalva do Gestor:') ?? ''
              if (comment.trim()) onGiveAssessment('ressalva', comment)
            }}
          >
            Registrar ressalva
          </Button>
        </div>
      </div>
    </div>
  )
}

/** Linha de entregável com validação e devolução (motivo em dialog inline). */
function ReviewDeliverableRow({
  item,
  busy,
  canDecide,
  onValidate,
  onReturn,
}: {
  item: ReturnType<typeof deliverableItemsFor>[number]
  busy: boolean
  canDecide: boolean
  onValidate: () => void
  onReturn: (reason: string) => void
}) {
  const [reason, setReason] = useState('')
  const [returning, setReturning] = useState(false)

  if (!returning) {
    return (
      <li className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{item.label}</p>
          {item.returnReason && (
            <p className="mt-0.5 text-xs font-semibold text-[#B32222]">
              Devolvido: {item.returnReason}
            </p>
          )}
          {item.validatedBy && (
            <p className="mt-0.5 text-xs text-muted-foreground">
              Validado por {item.validatedBy} em {formatDateTime(item.validatedAt ?? '')}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2">
          <StatusChip status={item.status} />
          {canDecide && (
            <>
              <Button type="button" size="sm" disabled={busy} onClick={onValidate}>
                {busy ? (
                  <Loader2 className="mr-1 size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Check className="mr-1 size-4" aria-hidden="true" />
                )}
                Validar
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setReturning(true)}
              >
                <Undo2 className="mr-1 size-4" aria-hidden="true" />
                Devolver
              </Button>
            </>
          )}
        </div>
      </li>
    )
  }

  return (
    <li className="rounded-lg border border-[#C62828]/30 bg-[#C62828]/[0.06] px-3 py-3">
      <div className="space-y-2">
        <Label htmlFor={`return-reason-${item.id}`}>
          Motivo da devolução de &ldquo;{item.label}&rdquo; (obrigatório)
        </Label>
        <Textarea
          id={`return-reason-${item.id}`}
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Explique o que precisa ser corrigido no técnico…"
          rows={2}
        />
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            disabled={busy || !reason.trim()}
            onClick={() => {
              onReturn(reason.trim())
              setReason('')
              setReturning(false)
            }}
          >
            <Undo2 className="mr-1 size-4" aria-hidden="true" />
            Confirmar devolução
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={() => {
              setReason('')
              setReturning(false)
            }}
          >
            Cancelar
          </Button>
        </div>
      </div>
    </li>
  )
}
