/**
 * Assistente IA — widget fixo em TODAS as telas (canto inferior direito).
 *
 * O botão "Assistente" abre o painel lateral de conversa. Dentro do diálogo
 * de detalhes da OS, o OrderDetailDialog publica o id público via
 * setAssistantOrderContext e TODA mensagem vai com orderId — o servidor
 * completa cliente, ativo, sintoma e histórico. Nada grava na OS sem o
 * clique em "Usar na OS" (que chama orderService.saveRootCauseNotes).
 *
 * Atalhos extra:
 * - "Roteiro do dia" (Técnico/Parceiro): resposta montada LOCALMENTE, sem
 *   chamada de IA — lista das OS de hoje ordenada por prioridade → prazo de
 *   SLA → cidade, com link "Abrir rota no Google Maps" (directions).
 * - "Perguntar sobre os dados" (Gestor/Líder/Comercial): pergunta livre
 *   respondida pelo SERVIDOR (assistant_data_query.pb.js), que aplica a
 *   matriz de visibilidade e devolve a resposta + as OS citadas.
 */
import { useEffect, useRef, useState } from 'react'
import { Bot, Loader2, MapPin, MessageCircle, Sparkles, X } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useToast } from '@/hooks/use-toast'
import { useProfile } from '@/contexts/ProfileContext'
import { cn } from '@/lib/utils'
import { orderService } from '@/services/orderService'
import {
  ASSISTANT_ORDER_EVENT,
  AssistantForbiddenError,
  assistantOrderIdFromEvent,
  askAssistant,
  setAssistantOrderContext,
  type AssistantHistoryItem,
} from '@/services/assistantService'
import { askAssistantDataQuery } from '@/services/assistantDataQueryService'
import {
  GOOGLE_MAX_STOPS,
  mapsDirectionsUrl,
  roteiroAddress,
  roteiroReply,
  carregarRoteiroDoDia,
} from '@/components/assistant/roteiroDoDia'
import type { ServiceOrder } from '@/services/orderService'

interface PanelMessage {
  role: 'user' | 'assistant'
  content: string
  /** Texto de diagnóstico que pode ser gravado na OS com "Usar na OS". */
  diagnosable: boolean
  /** Link do Google Maps (só na resposta do "Roteiro do dia"). */
  mapsUrl?: string
  /** Números das OS citadas (só na resposta de "Perguntar sobre os dados"). */
  osUsadas?: string[]
}

const SHORTCUTS: Array<{ label: string; message: string; diagnosable: boolean }> = [
  {
    label: 'Diagnosticar problema',
    message:
      'Diagnostique o problema desta OS: analise o sintoma relatado, o ativo e o histórico e sugira a causa provável e a solução.',
    diagnosable: true,
  },
  {
    label: 'Resumo e relatório da OS',
    message:
      'Gere um resumo e um relatório desta OS com cliente, ativo, atividades realizadas, causa e recomendações.',
    diagnosable: false,
  },
]

/** Perfis que podem perguntar sobre os dados (o servidor confirma com 403). */
const DATA_QUERY_PROFILES: ReadonlySet<string> = new Set(['gestor', 'lider', 'comercial'])

export function AssistenteWidget() {
  const { toast } = useToast()
  const { profile, user, authenticated } = useProfile()
  const [open, setOpen] = useState(false)
  const [orderId, setOrderId] = useState<string | null>(null)
  const [messages, setMessages] = useState<PanelMessage[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState(false)
  const [savingMessageIndex, setSavingMessageIndex] = useState<number | null>(null)
  const [dataQueryOpen, setDataQueryOpen] = useState(false)
  const [dataQueryDraft, setDataQueryDraft] = useState('')
  const [roteiroBusy, setRoteiroBusy] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const dataQueryInputRef = useRef<HTMLInputElement>(null)

  const canDataQuery = authenticated && DATA_QUERY_PROFILES.has(profile)
  // Roteiro do dia: só quem tem "minhas OS" (Técnico e Parceiro têm
  // technicianId no user). Gestor/Líder/Comercial não têm roteiro próprio.
  const canRoteiro = authenticated && Boolean(user?.technicianId)

  // A OS aberta em tela chega por evento (OrderDetailDialog publica; ao fechar, null).
  useEffect(() => {
    const handler = (event: Event) => setOrderId(assistantOrderIdFromEvent(event))
    window.addEventListener(ASSISTANT_ORDER_EVENT, handler)
    return () => window.removeEventListener(ASSISTANT_ORDER_EVENT, handler)
  }, [])

  useEffect(() => {
    if (open) inputRef.current?.focus()
  }, [open])

  useEffect(() => {
    if (dataQueryOpen) dataQueryInputRef.current?.focus()
  }, [dataQueryOpen])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight })
  }, [messages, busy])

  function pushAssistant(content: string, extra: Partial<PanelMessage> = {}) {
    setMessages((prev) => [...prev, { role: 'assistant', content, diagnosable: false, ...extra }])
  }

  async function send(message: string, diagnosable: boolean) {
    const text = message.trim()
    if (!text || busy) return
    setDraft('')
    setMessages((prev) => [...prev, { role: 'user', content: text, diagnosable: false }])
    setBusy(true)
    try {
      const history: AssistantHistoryItem[] = messages.map((item) => ({
        role: item.role,
        content: item.content,
      }))
      const reply = await askAssistant(orderId, text, history)
      pushAssistant(reply, { diagnosable })
    } catch (error) {
      handleAssistantError(error)
    } finally {
      setBusy(false)
      inputRef.current?.focus()
    }
  }

  function handleAssistantError(error: unknown) {
    const description =
      error instanceof AssistantForbiddenError
        ? error.message
        : error instanceof Error
          ? error.message
          : 'Assistente indisponível. Tente novamente.'
    toast({ title: 'Assistente', description, variant: 'destructive' })
    pushAssistant(description)
  }

  /** "Roteiro do dia": montagem local (offline-friendly), sem IA e sem escrita. */
  async function handleRoteiro() {
    if (roteiroBusy || busy) return
    setRoteiroBusy(true)
    const today = new Intl.DateTimeFormat('pt-BR', {
      weekday: 'long',
      day: '2-digit',
      month: 'long',
    }).format(new Date())
    setMessages((prev) => [
      ...prev,
      { role: 'user', content: 'Roteiro do dia', diagnosable: false },
    ])
    try {
      const orders: ServiceOrder[] = await carregarRoteiroDoDia(user?.technicianId)
      const validAddresses = orders.map((order) => roteiroAddress(order)).filter(Boolean)
      const mapsUrl =
        validAddresses.length > 1
          ? mapsDirectionsUrl(validAddresses)
          : validAddresses.length === 1
            ? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(validAddresses[0])}`
            : ''
      pushAssistant(roteiroReply(orders, today), { mapsUrl })
    } catch (error) {
      handleAssistantError(error)
    } finally {
      setRoteiroBusy(false)
      inputRef.current?.focus()
    }
  }

  /** "Perguntar sobre os dados": pergunta livre respondida pelo SERVIDOR. */
  async function handleDataQuery() {
    const question = dataQueryDraft.trim()
    if (!question || busy) return
    setDataQueryDraft('')
    setDataQueryOpen(false)
    setMessages((prev) => [...prev, { role: 'user', content: question, diagnosable: false }])
    setBusy(true)
    try {
      const result = await askAssistantDataQuery(question)
      pushAssistant(result.reply, { osUsadas: result.osUsadas })
    } catch (error) {
      handleAssistantError(error)
    } finally {
      setBusy(false)
      inputRef.current?.focus()
    }
  }

  /** Grava o diagnóstico na OS — SOMENTE com o clique explícito do usuário. */
  async function handleUseOnOrder(index: number) {
    const message = messages[index]
    if (!message?.diagnosable || !orderId || savingMessageIndex !== null) return
    setSavingMessageIndex(index)
    try {
      await orderService.saveRootCauseNotes(orderId, {
        rootCauseText: message.content,
        symptom: messages.find((item) => item.role === 'user')?.content ?? '',
      })
      toast({
        title: 'Diagnóstico salvo na OS',
        description: `Registrado no histórico de ${orderId}.`,
      })
      setMessages((prev) =>
        prev.map((item, i) => (i === index ? { ...item, diagnosable: false } : item)),
      )
    } catch (error) {
      toast({
        title: 'Não foi possível salvar na OS',
        description: error instanceof Error ? error.message : 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setSavingMessageIndex(null)
    }
  }

  async function handleCopy(index: number) {
    try {
      await navigator.clipboard.writeText(messages[index].content)
      toast({ title: 'Texto copiado', description: 'Cole no relatório da OS quando quiser.' })
    } catch {
      toast({
        title: 'Não foi possível copiar',
        description: 'Selecione o texto e copie manualmente.',
        variant: 'destructive',
      })
    }
  }

  return (
    <>
      {/* Botão fixo em todas as telas */}
      {!open && (
        <Button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Abrir Assistente"
          className="fixed bottom-5 right-5 z-50 h-12 gap-2 rounded-full bg-[#4D7C0F] px-5 text-sm font-semibold text-white shadow-lg hover:bg-[#3E650B] motion-safe:transition-transform motion-safe:hover:scale-[1.03]"
        >
          <MessageCircle className="size-5" aria-hidden="true" />
          Assistente
        </Button>
      )}

      {/* Painel lateral de conversa */}
      <aside
        aria-label="Assistente"
        className={cn(
          'fixed inset-y-0 right-0 z-50 flex w-full max-w-sm flex-col border-l border-border bg-background shadow-xl motion-safe:transition-transform motion-safe:duration-200',
          open ? 'translate-x-0' : 'translate-x-full pointer-events-none',
        )}
        aria-hidden={!open}
      >
        <div className="flex items-center justify-between border-b border-border px-4 py-3">
          <div className="flex items-center gap-2">
            <span className="flex size-8 items-center justify-center rounded-full bg-[#4D7C0F]/15">
              <Bot className="size-4 text-[#4D7C0F]" aria-hidden="true" />
            </span>
            <div>
              <p className="text-sm font-semibold text-foreground">Assistente</p>
              <p className="text-xs text-muted-foreground">
                {orderId ? `Contexto: OS ${orderId}` : 'Conversa geral'}
              </p>
            </div>
          </div>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Fechar Assistente"
            onClick={() => setOpen(false)}
          >
            <X className="size-4" aria-hidden="true" />
          </Button>
        </div>

        {messages.length === 0 && (
          <div className="flex flex-wrap gap-2 border-b border-border px-4 py-3">
            {SHORTCUTS.map((shortcut) => (
              <Button
                key={shortcut.label}
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => void send(shortcut.message, shortcut.diagnosable)}
              >
                <Sparkles className="mr-1.5 size-4" aria-hidden="true" />
                {shortcut.label}
              </Button>
            ))}
            {canRoteiro && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy || roteiroBusy}
                onClick={() => void handleRoteiro()}
              >
                {roteiroBusy ? (
                  <Loader2 className="mr-1.5 size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <MapPin className="mr-1.5 size-4" aria-hidden="true" />
                )}
                Roteiro do dia
              </Button>
            )}
            {canDataQuery && (
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => setDataQueryOpen(true)}
              >
                <Sparkles className="mr-1.5 size-4" aria-hidden="true" />
                Perguntar sobre os dados
              </Button>
            )}
          </div>
        )}

        {dataQueryOpen && (
          <form
            className="flex flex-col gap-2 border-b border-border px-4 py-3"
            onSubmit={(event) => {
              event.preventDefault()
              void handleDataQuery()
            }}
          >
            <label htmlFor="assistente-dados" className="text-xs font-medium text-foreground">
              Sua pergunta sobre os dados
            </label>
            <div className="flex items-center gap-2">
              <Input
                id="assistente-dados"
                ref={dataQueryInputRef}
                value={dataQueryDraft}
                onChange={(event) => setDataQueryDraft(event.target.value)}
                placeholder="Ex.: quantas OS abertas por cliente?"
                autoComplete="off"
              />
              <Button type="submit" size="sm" disabled={busy || !dataQueryDraft.trim()}>
                Perguntar
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setDataQueryOpen(false)}
              >
                Cancelar
              </Button>
            </div>
          </form>
        )}

        <div
          ref={listRef}
          className="flex-1 space-y-3 overflow-y-auto px-4 py-3"
          role="log"
          aria-live="polite"
        >
          {messages.map((message, index) => (
            <div key={index}>
              <div
                className={cn(
                  'max-w-[85%] whitespace-pre-wrap rounded-xl px-3 py-2 text-sm',
                  message.role === 'user'
                    ? 'ml-auto bg-[#4D7C0F] text-white'
                    : 'bg-muted text-foreground',
                )}
              >
                {message.content}
              </div>
              {message.mapsUrl && (
                <a
                  href={message.mapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-semibold text-[#4D7C0F] underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <MapPin className="size-4" aria-hidden="true" />
                  Abrir rota no Google Maps
                  {message.content.split('\n').filter((linha) => linha.match(/^\d+\./)).length >
                  GOOGLE_MAX_STOPS
                    ? ' (primeiras paradas)'
                    : ''}
                </a>
              )}
              {message.osUsadas && message.osUsadas.length > 0 && (
                <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                  <span className="text-xs text-muted-foreground">OS citadas:</span>
                  {message.osUsadas.map((numero) => (
                    <span
                      key={numero}
                      className="rounded-full bg-[#4D7C0F]/10 px-2 py-0.5 text-xs font-semibold text-[#3E650B]"
                    >
                      {numero}
                    </span>
                  ))}
                </div>
              )}
              {message.diagnosable && orderId && (
                <div className="mt-1.5 flex gap-2">
                  <Button
                    type="button"
                    size="sm"
                    disabled={savingMessageIndex !== null}
                    onClick={() => void handleUseOnOrder(index)}
                  >
                    {savingMessageIndex === index ? (
                      <Loader2 className="mr-1.5 size-3.5 animate-spin" aria-hidden="true" />
                    ) : null}
                    Usar na OS
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => void handleCopy(index)}
                  >
                    Copiar texto
                  </Button>
                </div>
              )}
              {message.diagnosable && !orderId && (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  className="mt-1.5"
                  onClick={() => void handleCopy(index)}
                >
                  Copiar texto
                </Button>
              )}
            </div>
          ))}
          {busy && (
            <p className="flex items-center gap-2 text-xs text-muted-foreground" role="status">
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              Assistente pensando…
            </p>
          )}
        </div>

        <form
          className="flex items-center gap-2 border-t border-border p-3"
          onSubmit={(event) => {
            event.preventDefault()
            void send(draft, false)
          }}
        >
          <label htmlFor="assistente-input" className="sr-only">
            Mensagem para o assistente
          </label>
          <Input
            id="assistente-input"
            ref={inputRef}
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            placeholder={orderId ? `Pergunte sobre a OS ${orderId}…` : 'Pergunte algo…'}
            autoComplete="off"
          />
          <Button type="submit" size="sm" disabled={busy || !draft.trim()}>
            Enviar
          </Button>
        </form>
      </aside>
    </>
  )
}
