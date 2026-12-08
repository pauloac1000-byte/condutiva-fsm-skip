import { useCallback, useEffect, useState } from 'react'
import { Loader2, MapPin, Sparkles, ThumbsUp, UserCheck } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { useToast } from '@/hooks/use-toast'
import { cn } from '@/lib/utils'
import {
  technicianSuggestionService,
  type TechnicianSuggestion,
} from '@/services/technicianSuggestion'
import type { ServiceOrder } from '@/data/exampleData'

/**
 * Seção "Sugestão de técnico" do diálogo de detalhes da OS: mostra os 3
 * melhores técnicos/parceiros (nota + motivo) e deixa o Líder Técnico
 * confirmar a designação com um clique. O Gestor acompanha em leitura — o
 * sistema nunca atribui sozinho.
 */
export function TechnicianSuggestionSection({
  order,
  canConfirm,
  onOrderChanged,
}: {
  order: ServiceOrder
  /** Verdadeiro só para o Líder Técnico — o Gestor acompanha em leitura. */
  canConfirm: boolean
  onOrderChanged?: () => void
}) {
  const { toast } = useToast()
  const [suggestions, setSuggestions] = useState<TechnicianSuggestion[]>([])
  const [loading, setLoading] = useState(true)
  const [busyId, setBusyId] = useState<string | null>(null)

  const reload = useCallback(async () => {
    setLoading(true)
    try {
      setSuggestions(await technicianSuggestionService.suggestForOrder(order.id))
    } catch {
      setSuggestions([])
    } finally {
      setLoading(false)
    }
  }, [order.id])

  useEffect(() => {
    void reload()
  }, [reload])

  async function handleConfirm(memberId: string, memberName: string) {
    setBusyId(memberId)
    try {
      await technicianSuggestionService.confirmSuggestion(order.id, memberId)
      toast({
        title: 'Técnico designado',
        description: `${memberName} ficou designado à OS ${order.id} por confirmação do Líder Técnico.`,
      })
      await reload()
      onOrderChanged?.()
    } catch (error) {
      toast({
        title: error instanceof Error ? error.message : 'Não foi possível designar o técnico.',
        variant: 'destructive',
      })
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section aria-labelledby="order-suggestion-heading">
      <h3
        id="order-suggestion-heading"
        className="flex items-center gap-2 text-sm font-bold uppercase tracking-wide text-muted-foreground"
      >
        <Sparkles className="size-4" aria-hidden="true" />
        Sugestão de técnico
      </h3>
      <p className="mt-1 text-xs text-muted-foreground">
        Nota por habilidade no equipamento, distância da base até a planta, certificações exigidas e
        carga de OS na data. O Líder Técnico confirma — o sistema não designa sozinho.
      </p>

      {loading ? (
        <div className="mt-3 flex items-center gap-2 rounded-xl border border-border bg-muted/35 p-4 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Calculando sugestões…
        </div>
      ) : suggestions.length === 0 ? (
        <p className="mt-3 rounded-xl border border-dashed border-border bg-muted/35 p-4 text-center text-sm text-muted-foreground">
          Nenhum técnico ativo disponível para a sugestão.
        </p>
      ) : (
        <ul className="mt-3 space-y-2" role="list">
          {suggestions.map((suggestion, index) => {
            const isAssigned = order.technicianId === suggestion.memberId
            return (
              <li
                key={suggestion.memberId}
                className={cn(
                  'rounded-xl border p-3 transition-colors',
                  isAssigned ? 'border-[#B9D232] bg-[#B9D232]/10' : 'border-border bg-card',
                )}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-[#B9D232] text-xs font-bold text-[#1a2b12]">
                      {index + 1}º
                    </span>
                    <span className="text-sm font-semibold text-foreground">{suggestion.name}</span>
                    <Badge variant="outline" className="text-[11px]">
                      {suggestion.kind}
                    </Badge>
                    {suggestion.regionPriority && (
                      <Badge className="bg-[#B9D232] text-[11px] text-[#1a2b12]">
                        Prioridade regional
                      </Badge>
                    )}
                    {isAssigned && (
                      <Badge
                        variant="outline"
                        className="border-[#B9D232] text-[11px] text-foreground"
                      >
                        <UserCheck className="mr-1 size-3" aria-hidden="true" />
                        Designado
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span
                      className="text-sm font-bold tabular-nums"
                      title="Nota combinada de habilidade, distância, certificações e carga"
                    >
                      {suggestion.score} pts
                    </span>
                    {canConfirm ? (
                      <Button
                        size="sm"
                        disabled={!isAssigned && busyId !== null}
                        onClick={() => void handleConfirm(suggestion.memberId, suggestion.name)}
                      >
                        {busyId === suggestion.memberId ? (
                          <Loader2 className="mr-1 size-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <ThumbsUp className="mr-1 size-4" aria-hidden="true" />
                        )}
                        Designar
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground">
                        Confirmação do Líder Técnico
                      </span>
                    )}
                  </div>
                </div>
                <ul className="mt-2 space-y-0.5 text-xs text-muted-foreground" role="list">
                  {suggestion.reasons.map((reason) => (
                    <li key={reason} className="flex items-start gap-1.5">
                      <MapPin className="mt-0.5 size-3 shrink-0" aria-hidden="true" />
                      <span>{reason}</span>
                    </li>
                  ))}
                </ul>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
