/**
 * Quadro "Entregáveis" do diálogo de Detalhes da OS (a camada de serviços
 * orderDeliverables é a única fonte de regra — aqui é só interface).
 *
 * Cada item (relatório + aceite sempre; um laudo por sensor calibrado) mostra
 * o status Pendente / Anexado / Validado / Devolvido. Quem executa anexa o
 * arquivo local; Validar e Devolver (com justificativa obrigatória) só
 * aparecem para Gestor e Líder Técnico. Quando devolvido, a justificativa é
 * exibida em vermelho.
 */
import { useRef, useState } from 'react'
import { CheckCircle2, Loader2, Paperclip, Undo2, XCircle } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatDateTime } from '@/components/dashboard/DashboardPrimitives'
import type { DeliverableItemStatus, DeliverableItemView } from '@/services/orderDeliverables'

const STATUS_BADGE: Record<DeliverableItemStatus, string> = {
  Pendente: 'border-[#6B6B6B]/25 bg-[#6B6B6B]/[0.10] text-[#4F4F4F]',
  Anexado: 'border-[#B9D232]/45 bg-[#B9D232]/[0.22] text-[#111311]',
  Validado: 'border-[#2E7D32]/25 bg-[#2E7D32]/[0.10] text-[#2E7D32]',
  Devolvido: 'border-[#C62828]/30 bg-[#C62828]/[0.10] text-[#B32222]',
}

function DeliverableRow({
  item,
  canAttach,
  canReview,
  busy,
  onAttach,
  onValidate,
  onReturn,
}: {
  item: DeliverableItemView
  canAttach: boolean
  canReview: boolean
  busy: boolean
  onAttach: (itemId: string, fileName: string) => void
  onValidate: (itemId: string) => void
  onReturn: (itemId: string, reason: string) => void
}) {
  const fileInput = useRef<HTMLInputElement | null>(null)
  const [fileName, setFileName] = useState('')
  const [returning, setReturning] = useState(false)
  const [reason, setReason] = useState('')

  return (
    <li className="rounded-xl border border-border bg-muted/25 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">{item.label}</p>
          {(item.attachedBy || item.validatedBy) && (
            <p className="mt-1 text-xs text-muted-foreground">
              {item.attachedBy && `Anexado por ${item.attachedBy}`}
              {item.attachedAt && ` · ${formatDateTime(item.attachedAt)}`}
              {item.validatedBy &&
                ` · Validado por ${item.validatedBy}${
                  item.validatedAt ? `, ${formatDateTime(item.validatedAt)}` : ''
                }`}
            </p>
          )}
        </div>
        <Badge variant="outline" className={`whitespace-nowrap ${STATUS_BADGE[item.status]}`}>
          {item.status}
        </Badge>
      </div>

      {item.status === 'Devolvido' && item.returnReason && (
        <p
          role="note"
          className="mt-2 rounded-lg bg-[#C62828]/[0.08] px-3 py-2 text-xs font-medium text-[#B32222]"
        >
          <XCircle className="mr-1 inline size-3.5 align-[-2px]" aria-hidden="true" />
          Devolvido por {item.returnedBy}
          {item.returnedAt ? `, ${formatDateTime(item.returnedAt)}` : ''}: {item.returnReason}
        </p>
      )}

      {/* Ações do técnico/parceiro (e qualquer perfil com mutação da OS). */}
      {canAttach && item.status !== 'Validado' && (
        <div className="mt-3 space-y-2">
          <input
            ref={fileInput}
            id={`deliverable-file-${item.id}`}
            type="file"
            className="sr-only"
            aria-label={`Anexar arquivo para ${item.label}`}
            onChange={(event) => {
              const file = event.target.files?.[0]
              setFileName(file?.name ?? '')
            }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant={item.status === 'Pendente' ? 'default' : 'outline'}
              disabled={busy}
              onClick={() => fileInput.current?.click()}
            >
              <Paperclip className="mr-1.5 size-4" aria-hidden="true" />
              Anexar
            </Button>
            {fileName && <span className="text-xs text-muted-foreground">{fileName}</span>}
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={busy || !fileName}
              onClick={() => {
                onAttach(item.id, fileName)
                setFileName('')
                if (fileInput.current) fileInput.current.value = ''
              }}
            >
              {busy && <Loader2 className="mr-1 size-4 animate-spin" aria-hidden="true" />}
              Salvar anexo
            </Button>
          </div>
        </div>
      )}

      {/* Alçada de Gestor/Líder Técnico: validar ou devolver com justificativa. */}
      {canReview && item.status === 'Anexado' && (
        <div className="mt-3 space-y-2 border-t border-border pt-3">
          {returning ? (
            <div className="space-y-2">
              <Label htmlFor={`deliverable-reason-${item.id}`}>Justificativa da devolução</Label>
              <Input
                id={`deliverable-reason-${item.id}`}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                placeholder="Ex.: laudo sem assinatura do responsável…"
                autoComplete="off"
              />
              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="destructive"
                  disabled={busy || !reason.trim()}
                  onClick={() => {
                    onReturn(item.id, reason.trim())
                    setReason('')
                    setReturning(false)
                  }}
                >
                  {busy && <Loader2 className="mr-1 size-4 animate-spin" aria-hidden="true" />}
                  Confirmar devolução
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => {
                    setReturning(false)
                    setReason('')
                  }}
                >
                  Cancelar
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" disabled={busy} onClick={() => onValidate(item.id)}>
                <CheckCircle2 className="mr-1.5 size-4" aria-hidden="true" />
                Validar
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setReturning(true)}
              >
                <Undo2 className="mr-1.5 size-4" aria-hidden="true" />
                Devolver
              </Button>
            </div>
          )}
        </div>
      )}
    </li>
  )
}

export function DeliverablesBoard({
  items,
  canAttach,
  canReview,
  busyItemId,
  onAttach,
  onValidate,
  onReturn,
}: {
  items: DeliverableItemView[]
  canAttach: boolean
  canReview: boolean
  busyItemId: string | null
  onAttach: (itemId: string, fileName: string) => void
  onValidate: (itemId: string) => void
  onReturn: (itemId: string, reason: string) => void
}) {
  return (
    <ul className="space-y-2" role="list">
      {items.map((item) => (
        <DeliverableRow
          key={item.id}
          item={item}
          canAttach={canAttach}
          canReview={canReview}
          busy={busyItemId === item.id}
          onAttach={onAttach}
          onValidate={onValidate}
          onReturn={onReturn}
        />
      ))}
    </ul>
  )
}
