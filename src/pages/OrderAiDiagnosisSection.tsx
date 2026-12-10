/**
 * Diagnóstico assistido por IA (Groq) na OS: o técnico descreve o sintoma
 * e recebe as 3 causas mais prováveis; e um botão gera o texto de "causa
 * raiz e solução" a partir das anotações, para ele revisar e salvar.
 *
 * Regras:
 * - toda falha (rede, Groq, chave) vira "IA indisponível" inline, sem
 *   quebrar o resto do diálogo;
 * - NADA grava na OS sem o técnico confirmar explicitamente;
 * - o texto confirmado vai para o histórico da OS, uma única gravação
 *   (orderService/mutateStored + appendHistory).
 */
import { useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { fetchLikelyCauses, fetchRootCauseText } from '@/services/aiDiagnosisService'
import { AiUnavailableError, type LikelyCause } from '@/services/aiDiagnosisService'
import { orderService, type ServiceOrder } from '@/services/orderService'

/** Propriedades da seção: a OS em tela e o callback após gravar nela. */
interface AiDxSectionProps {
  order: ServiceOrder
  onOrderChanged: () => void
}

export function AiDiagnosisSection({ order, onOrderChanged }: AiDxSectionProps) {
  const [sintoma, setSintoma] = useState('')
  const [causes, setCauses] = useState<LikelyCause[] | null>(null)
  const [causesLoading, setCausesLoading] = useState(false)
  const [causesError, setCausesError] = useState<string | null>(null)

  const [rootCause, setRootCause] = useState<string | null>(null)
  const [rootCauseDraft, setRootCauseDraft] = useState('')
  const [rootLoading, setRootLoading] = useState(false)
  const [rootError, setRootError] = useState<string | null>(null)
  const [saveBusy, setSaveBusy] = useState(false)

  async function handleSuggestCauses() {
    if (!sintoma.trim()) return
    setCausesLoading(true)
    setCausesError(null)
    try {
      setCauses(await fetchLikelyCauses(order.id, sintoma.trim()))
    } catch (error) {
      setCauses(null)
      setCausesError(error instanceof AiUnavailableError ? error.message : 'IA indisponível')
    } finally {
      setCausesLoading(false)
    }
  }

  async function handleGenerateRootCause() {
    setRootLoading(true)
    setRootError(null)
    try {
      const text = await fetchRootCauseText(order.id, sintoma.trim())
      setRootCause(text)
      setRootCauseDraft(text)
    } catch (error) {
      setRootCause(null)
      setRootCauseDraft('')
      setRootError(error instanceof AiUnavailableError ? error.message : 'IA indisponível')
    } finally {
      setRootLoading(false)
    }
  }

  async function handleConfirmSave() {
    const text = rootCauseDraft.trim()
    if (!text) return
    setSaveBusy(true)
    try {
      await orderService.saveRootCauseNotes(order.id, {
        rootCauseText: text,
        symptom: sintoma.trim(),
      })
      setRootCause(null)
      setRootCauseDraft('')
      setSintoma('')
      setCauses(null)
      onOrderChanged()
    } catch {
      // A gravação falhou (permissão/rede): a OS permanece como estava.
      setRootError('Não foi possível salvar na OS. Tente novamente.')
    } finally {
      setSaveBusy(false)
    }
  }

  return (
    <section
      aria-labelledby="order-ai-heading"
      className="rounded-xl border border-border bg-muted/25 p-4"
    >
      <h3
        id="order-ai-heading"
        className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted-foreground"
      >
        <Sparkles className="size-4" aria-hidden="true" />
        Diagnóstico assistido por IA
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        A IA sugere; quem valida e grava é você. Nada é salvo na OS sem a sua confirmação.
      </p>

      <div className="mt-3 space-y-1.5">
        <Label htmlFor="ai-symptom">Descrição do sintoma / anotações do técnico</Label>
        <Textarea
          id="ai-symptom"
          value={sintoma}
          onChange={(event) => setSintoma(event.target.value)}
          placeholder="Ex.: sensor de umidade do silo 3 lendo fixo em 0% desde ontem; conector aparenta oxidação…"
          rows={4}
        />
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={causesLoading || !sintoma.trim()}
          onClick={() => void handleSuggestCauses()}
        >
          {causesLoading ? (
            <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="mr-1.5 size-4" aria-hidden="true" />
          )}
          Sugerir causas prováveis
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={rootLoading || !sintoma.trim()}
          onClick={() => void handleGenerateRootCause()}
        >
          {rootLoading ? (
            <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />
          ) : (
            <Sparkles className="mr-1.5 size-4" aria-hidden="true" />
          )}
          Gerar causa raiz e solução
        </Button>
      </div>

      {causesError && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {causesError}
        </p>
      )}

      {causes && causes.length > 0 && (
        <ol className="mt-3 space-y-2" role="list">
          {causes.map((cause, index) => (
            <li
              key={`${cause.titulo}-${index}`}
              className="rounded-lg border border-border bg-background p-3"
            >
              <p className="text-sm font-medium text-foreground">
                {index + 1}. {cause.titulo}
              </p>
              {cause.motivo && <p className="mt-1 text-xs text-muted-foreground">{cause.motivo}</p>}
            </li>
          ))}
        </ol>
      )}

      {rootError && (
        <p role="alert" className="mt-3 text-sm text-destructive">
          {rootError}
        </p>
      )}

      {rootCause !== null && (
        <div className="mt-3 space-y-1.5">
          <Label htmlFor="ai-root-cause">Causa raiz e solução (edição livre antes de salvar)</Label>
          <Textarea
            id="ai-root-cause"
            value={rootCauseDraft}
            onChange={(event) => setRootCauseDraft(event.target.value)}
            rows={5}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              disabled={saveBusy || !rootCauseDraft.trim()}
              onClick={() => void handleConfirmSave()}
            >
              {saveBusy && <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />}
              Confirmar e salvar na OS
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={saveBusy}
              onClick={() => {
                setRootCause(null)
                setRootCauseDraft('')
              }}
            >
              Descartar
            </Button>
            <p className="text-xs text-muted-foreground">Salvo apenas no histórico da OS.</p>
          </div>
        </div>
      )}
    </section>
  )
}
