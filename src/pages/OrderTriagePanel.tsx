import { CheckCircle2, Loader2, PhoneCall, RadioTower, Wrench } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { StatusBadge, formatDate } from '@/components/dashboard/DashboardPrimitives'
import { AssetTypeBadge } from '@/pages/AssetShared'
import type { TriageContextData } from '@/services/triageService'
import type { TriageOutcome, TriageQuestion } from '@/data/exampleData'

const OUTCOME_BUTTONS: Array<{
  outcome: TriageOutcome
  label: string
  description: string
  variant: 'default' | 'outline' | 'destructive'
  icon: typeof CheckCircle2
}> = [
  {
    outcome: 'Resolvido remotamente',
    label: 'Resolvido remotamente',
    description: 'Conclui a OS sem deslocamento (Gestor/Líder).',
    variant: 'default',
    icon: CheckCircle2,
  },
  {
    outcome: 'Precisa de visita',
    label: 'Precisa de visita',
    description: 'A OS volta para "Agendada".',
    variant: 'outline',
    icon: Wrench,
  },
  {
    outcome: 'Precisa de peça',
    label: 'Precisa de peça',
    description: 'A OS vai para "Aguardando peça".',
    variant: 'destructive',
    icon: RadioTower,
  },
]

function InfoRow({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-1 sm:grid-cols-[10rem_1fr] sm:gap-4">
      <dt className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
        {label}
      </dt>
      <dd className="text-sm text-foreground">{children}</dd>
    </div>
  )
}

function QuestionField({
  question,
  value,
  disabled,
  onChange,
}: {
  question: TriageQuestion
  value: string
  disabled: boolean
  onChange: (answer: string) => void
}) {
  const fieldId = `triage-q-${question.id}`
  const helpId = `${fieldId}-help`

  if (question.kind === 'sim-nao') {
    return (
      <div className="space-y-2">
        <p id={fieldId} className="text-sm font-medium text-foreground">
          {question.question}
        </p>
        <p id={helpId} className="text-xs text-muted-foreground">
          {question.help}
        </p>
        <RadioGroup
          aria-labelledby={fieldId}
          aria-describedby={helpId}
          value={value}
          onValueChange={onChange}
          disabled={disabled}
          className="flex flex-wrap gap-4"
        >
          <div className="flex items-center gap-2">
            <RadioGroupItem value="Sim" id={`${fieldId}-sim`} />
            <Label htmlFor={`${fieldId}-sim`} className="font-normal">
              Sim
            </Label>
          </div>
          <div className="flex items-center gap-2">
            <RadioGroupItem value="Não" id={`${fieldId}-nao`} />
            <Label htmlFor={`${fieldId}-nao`} className="font-normal">
              Não
            </Label>
          </div>
        </RadioGroup>
      </div>
    )
  }

  if (question.kind === 'multipla-escolha') {
    return (
      <div className="space-y-2">
        <Label htmlFor={fieldId} className="font-medium">
          {question.question}
        </Label>
        <p id={helpId} className="text-xs text-muted-foreground">
          {question.help}
        </p>
        <select
          id={fieldId}
          value={value}
          disabled={disabled}
          aria-describedby={helpId}
          onChange={(event) => onChange(event.target.value)}
          className="h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <option value="">Selecione…</option>
          {(question.options ?? []).map((option) => (
            <option key={option} value={option}>
              {option}
            </option>
          ))}
        </select>
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <Label htmlFor={fieldId} className="font-medium">
        {question.question}
      </Label>
      <p id={helpId} className="text-xs text-muted-foreground">
        {question.help}
      </p>
      <Input
        id={fieldId}
        value={value}
        disabled={disabled}
        aria-describedby={helpId}
        autoComplete="off"
        onChange={(event) => onChange(event.target.value)}
        placeholder="Resposta do cliente…"
      />
    </div>
  )
}

export function TriagePanel({
  triage,
  loading,
  canOperate,
  busy,
  answers,
  note,
  onAnswerChange,
  onNoteChange,
  onRecord,
}: {
  triage: TriageContextData | null
  loading: boolean
  canOperate: boolean
  busy: boolean
  answers: Record<string, string>
  note: string
  onAnswerChange: (questionId: string, answer: string) => void
  onNoteChange: (note: string) => void
  onRecord: (outcome: TriageOutcome) => void
}) {
  if (loading) {
    return (
      <p className="flex items-center gap-2 py-4 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        Carregando triagem…
      </p>
    )
  }

  if (!triage) {
    return (
      <p role="alert" className="py-4 text-sm text-destructive">
        Não foi possível carregar o contexto de triagem remota.
      </p>
    )
  }

  return (
    <div className="space-y-6">
      <section
        aria-labelledby="triage-asset-heading"
        className="rounded-xl border border-border bg-muted/25 p-4"
      >
        <h4
          id="triage-asset-heading"
          className="text-sm font-bold uppercase tracking-wide text-muted-foreground"
        >
          Ativo em triagem
        </h4>
        <dl className="mt-3 space-y-2.5">
          <InfoRow label="Tipo">
            <AssetTypeBadge type={triage.asset.type} />
          </InfoRow>
          <InfoRow label="Modelo">{triage.asset.model}</InfoRow>
          <InfoRow label="Nº de série">{triage.asset.serialNumber}</InfoRow>
          {triage.asset.installationPoint && (
            <InfoRow label="Ponto de instalação">{triage.asset.installationPoint}</InfoRow>
          )}
          {triage.asset.controllerModel && (
            <InfoRow label="Controlador">{triage.asset.controllerModel}</InfoRow>
          )}
        </dl>
      </section>

      <section aria-labelledby="triage-history-heading">
        <h4
          id="triage-history-heading"
          className="text-sm font-bold uppercase tracking-wide text-muted-foreground"
        >
          Histórico do ativo
        </h4>
        {triage.history.length > 0 ? (
          <ul className="mt-3 space-y-2" role="list">
            {triage.history.map((item) => (
              <li key={item.id} className="rounded-xl border border-border bg-muted/25 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-semibold text-foreground">
                    {item.number}
                  </span>
                  <StatusBadge status={item.status} />
                  <span className="text-xs text-muted-foreground">{formatDate(item.openedAt)}</span>
                </div>
                <p className="mt-1 text-sm text-foreground">{item.description}</p>
                {item.lastEvent && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    Último registro: {item.lastEvent}
                  </p>
                )}
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded-xl border border-dashed border-border bg-muted/35 p-4 text-center text-sm text-muted-foreground">
            Nenhuma ordem de serviço anterior registrada para este ativo.
          </p>
        )}
      </section>

      <section aria-labelledby="triage-matches-heading">
        <h4
          id="triage-matches-heading"
          className="text-sm font-bold uppercase tracking-wide text-muted-foreground"
        >
          Soluções semelhantes
        </h4>
        <p className="mt-1 text-xs text-muted-foreground">
          OS anteriores com o mesmo modelo de equipamento e sintoma semelhante.
        </p>
        {triage.matches.length > 0 ? (
          <ul className="mt-3 space-y-2" role="list">
            {triage.matches.map((match) => (
              <li key={match.id} className="rounded-xl border border-border bg-muted/25 p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-sm font-semibold text-foreground">
                    {match.orderNumber}
                  </span>
                  <AssetTypeBadge type={match.assetType} />
                  <Badge
                    variant="outline"
                    className={
                      match.resolvedRemotely
                        ? 'border-[#2E7D32]/40 bg-[#2E7D32]/10 text-[#2E7D32]'
                        : 'border-[#C62828]/40 bg-[#C62828]/10 text-[#B32222]'
                    }
                  >
                    {match.resolvedRemotely ? 'Resolvida sem deslocamento' : 'Resolveu com visita'}
                  </Badge>
                  <span className="text-xs text-muted-foreground">
                    Resolvida em {formatDate(match.resolvedAt)}
                  </span>
                </div>
                <p className="mt-1 text-sm text-foreground">
                  <span className="font-medium">Sintoma:</span> {match.symptom}
                </p>
                <p className="mt-1 text-sm text-foreground">
                  <span className="font-medium">Solução aplicada:</span> {match.appliedSolution}
                </p>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mt-3 rounded-xl border border-dashed border-border bg-muted/35 p-4 text-center text-sm text-muted-foreground">
            Nenhuma solução de OS anterior com o mesmo modelo e sintoma semelhante.
          </p>
        )}
      </section>

      <section aria-labelledby="triage-script-heading">
        <h4
          id="triage-script-heading"
          className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted-foreground"
        >
          <PhoneCall className="size-4" aria-hidden="true" />
          Roteiro de perguntas — {triage.scriptType}
        </h4>
        <p className="mt-1 text-xs text-muted-foreground">
          Conduza a ligação (ou vídeo) com o cliente registrando as respostas aqui.
        </p>
        <div className="mt-3 space-y-4">
          {triage.script.map((question) => (
            <QuestionField
              key={question.id}
              question={question}
              value={answers[question.id] ?? ''}
              disabled={!canOperate || busy}
              onChange={(answer) => onAnswerChange(question.id, answer)}
            />
          ))}
        </div>
        {canOperate && (
          <div className="mt-4 space-y-1.5">
            <Label htmlFor="triage-note">Observações da triagem (opcional)</Label>
            <Input
              id="triage-note"
              value={note}
              disabled={busy}
              autoComplete="off"
              onChange={(event) => onNoteChange(event.target.value)}
              placeholder="Resumo do entendimento, combinado com o cliente…"
            />
          </div>
        )}
      </section>

      <section aria-labelledby="triage-outcome-heading">
        <h4
          id="triage-outcome-heading"
          className="text-sm font-bold uppercase tracking-wide text-muted-foreground"
        >
          Resultado da triagem
        </h4>
        {canOperate ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {OUTCOME_BUTTONS.map(({ outcome, label, description, variant, icon: Icon }) => (
              <Button
                key={outcome}
                type="button"
                variant={variant}
                size="sm"
                disabled={busy}
                title={description}
                onClick={() => onRecord(outcome)}
              >
                {busy ? (
                  <Loader2 className="mr-1 size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Icon className="mr-1 size-4" aria-hidden="true" />
                )}
                {label}
              </Button>
            ))}
          </div>
        ) : (
          <p className="mt-3 rounded-xl border border-dashed border-border bg-muted/35 p-4 text-sm text-muted-foreground">
            Seu perfil acompanha a triagem remota em modo somente leitura.
          </p>
        )}
      </section>
    </div>
  )
}
