import { useMemo, useRef, useState } from 'react'
import { extractPdfText } from '@/services/pdfTextExtractor'
import {
  AlertTriangle,
  Check,
  ClipboardPaste,
  FileText,
  Loader2,
  PackageSearch,
  Paperclip,
  Sparkles,
  Upload,
  X,
} from 'lucide-react'

import { Button } from '@/components/ui/button'
import { SuggestedRegistrationPanel } from '@/pages/OrderSuggestedRegistration'
import type { SuggestedClientData } from '@/services/clientService'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import {
  draftFromImport,
  matchParsedOrder,
  type ImportedOrderDraft,
} from '@/services/orderImportService'
import { extractOrderNumber, parseOrderText } from '@/services/orderImportParser'

interface ImportOrderDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Chamado ao aprovar: alimenta o formulário de OS com os dados sugeridos. */
  onApprove: (draft: ImportedOrderDraft) => void
}

export function ImportOrderDialog({ open, onOpenChange, onApprove }: ImportOrderDialogProps) {
  const [rawText, setRawText] = useState('')
  const [analyzed, setAnalyzed] = useState(false)
  const [fileName, setFileName] = useState('')
  const [extracting, setExtracting] = useState(false)
  const [extractionNotice, setExtractionNotice] = useState('')
  /**
   * Número da OS no formato "OS xxxx" (ex.: "OS 3060"): pré-preenchido
   * automaticamente com o que o PDF traz e SEMPRE editável pelo operador.
   */
  const [orderNumber, setOrderNumber] = useState('')
  /** Cadastro do cliente (e planta) APROVADO no painel de revisão. */
  const [approvedClient, setApprovedClient] = useState<SuggestedClientData | undefined>(undefined)
  /** Sugestão de cadastro descartada: segue sem gravar cliente novo. */
  const [registrationDiscarded, setRegistrationDiscarded] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const analysis = useMemo(() => {
    if (!analyzed) return null
    const parsed = parseOrderText(rawText)
    const match = matchParsedOrder(parsed)
    return { parsed, match, draft: draftFromImport(parsed, match) }
  }, [analyzed, rawText])

  const parsed = analysis?.parsed

  /** Aprovação do cadastro sugerido ainda pendente no painel de revisão? */
  const registrationPending = Boolean(
    analysis?.draft.suggestedRegistration && !approvedClient && !registrationDiscarded,
  )

  function reset() {
    setRawText('')
    setAnalyzed(false)
    setFileName('')
    setExtractionNotice('')
    setOrderNumber('')
    setApprovedClient(undefined)
    setRegistrationDiscarded(false)
  }

  async function handleFile(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    setFileName(file.name)
    setExtractionNotice('')
    setExtracting(true)
    try {
      const extraction = await extractPdfText(file)
      if (extraction.scanned) {
        setRawText('')
        setAnalyzed(false)
        setExtractionNotice(
          'Não foi possível extrair texto deste PDF — ele parece ser uma imagem (digitalizado). ' +
            'Cole o texto do relatório no campo abaixo para importar os dados.',
        )
        return
      }
      setRawText(extraction.text)
      setAnalyzed(false)
      // Número da OS: extraído automaticamente do texto do PDF, no formato
      // "OS xxxx"; se falhar, o campo fica vazio para o operador digitar.
      setOrderNumber(extractOrderNumber(extraction.text) ?? '')
      setExtractionNotice(
        `Texto extraído de "${file.name}" (${extraction.charCount} caracteres). ` +
          'Confira os dados sugeridos antes de aprovar.',
      )
    } finally {
      setExtracting(false)
    }
  }

  function handleApprove() {
    if (!analysis) return
    // Cadastro aprovado no painel de revisão prevalece sobre a sugestão bruta.
    // Descartado ou pendente, a sugestão NÃO segue adiante: sem aprovação não
    // há gravação de cliente/planta em nenhum outro ponto do fluxo.
    onApprove({
      ...analysis.draft,
      // O número revisado/editado pelo operador prevalece sobre a extração.
      orderNumber: orderNumber.trim() || analysis.draft.orderNumber,
      appliedClient: approvedClient ?? analysis.draft.appliedClient,
      suggestedRegistration: approvedClient ? undefined : analysis.draft.suggestedRegistration,
    })
    reset()
    onOpenChange(false)
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) reset()
        onOpenChange(next)
      }}
    >
      <DialogContent className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ClipboardPaste className="size-5" aria-hidden="true" />
            Importar OS
          </DialogTitle>
          <DialogDescription>
            Anexe o PDF da OS (ex.: “OS 1234” / “RELATÓRIO DE SERVIÇO - Nº 3.060”) ou cole o texto.
            Os dados sugeridos — inclusive cliente e planta — só entram na OS depois da sua
            aprovação: nada é gravado automaticamente.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="import-order-number">Número da OS</Label>
            <Input
              id="import-order-number"
              value={orderNumber}
              onChange={(event) => setOrderNumber(event.target.value)}
              placeholder="OS 3060"
              autoComplete="off"
            />
            <p className="text-xs text-muted-foreground">
              {orderNumber
                ? 'Preenchido automaticamente pelo PDF — corrija aqui se veio errado.'
                : 'Digite o número da OS quando o PDF não o trouxer (formato OS xxxx).'}
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="import-order-file">Upload do PDF da OS</Label>
            <input
              ref={fileInputRef}
              id="import-order-file"
              type="file"
              accept="application/pdf,.pdf"
              className="sr-only"
              onChange={(event) => void handleFile(event)}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={extracting}
                onClick={() => fileInputRef.current?.click()}
              >
                {extracting ? (
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                ) : (
                  <Upload className="size-4" aria-hidden="true" />
                )}
                {extracting ? 'Extraindo texto…' : 'Anexar PDF da OS'}
              </Button>
              {fileName && !extracting && (
                <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
                  <Paperclip className="size-3.5" aria-hidden="true" />
                  {fileName}
                </span>
              )}
            </div>
            {extractionNotice && (
              <p
                role="status"
                className={`text-xs ${extractionNotice.startsWith('Não foi possível') ? 'text-amber-700' : 'text-[#4D7C0F]'}`}
              >
                {extractionNotice}
              </p>
            )}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="import-order-text">Texto do relatório</Label>
            <Textarea
              id="import-order-text"
              value={rawText}
              onChange={(event) => {
                setRawText(event.target.value)
                setAnalyzed(false)
                setApprovedClient(undefined)
                setRegistrationDiscarded(false)
              }}
              placeholder="Cole aqui o texto completo do relatório de serviço…"
              rows={10}
              className="font-mono text-xs"
            />
          </div>

          {parsed && (
            <div className="space-y-3 rounded-lg border border-[#B9D232]/40 bg-[#B9D232]/[0.08] p-3">
              <p className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Sparkles className="size-4 text-[#4D7C0F]" aria-hidden="true" />
                Dados sugeridos {parsed.reportNumber ? `· relatório nº ${parsed.reportNumber}` : ''}
              </p>

              {parsed.warnings.length > 0 && (
                <ul className="space-y-1 text-xs text-amber-700" role="status">
                  {parsed.warnings.map((warning) => (
                    <li key={warning} className="flex items-start gap-1.5">
                      <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
                      {warning}
                    </li>
                  ))}
                </ul>
              )}

              <dl className="grid gap-x-4 gap-y-1 text-xs sm:grid-cols-2">
                <Field label="Solicitante" value={parsed.clientName} />
                <Field label="CNPJ" value={formatCnpj(parsed.cnpj)} />
                <Field label="Fantasia (planta)" value={parsed.plantName} />
                <Field
                  label="Cidade/UF"
                  value={[parsed.city, parsed.state].filter(Boolean).join(' / ')}
                />
                <Field
                  label="Data de abertura"
                  value={parsed.openedAt?.split('-').reverse().join('/')}
                />
                <Field
                  label="Previsão de entrega"
                  value={parsed.deliveryDate?.split('-').reverse().join('/')}
                />
                <Field label="Técnico citado" value={parsed.technicianName} />
                <Field label="Prioridade sugerida" value={parsed.priority} />
              </dl>

              {analysis && analysis.match.assetMatches.length > 0 && (
                <div className="rounded-md border border-[#B9D232]/30 bg-white/70 p-2">
                  <p className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-[#4D7C0F]">
                    <PackageSearch className="size-3.5" aria-hidden="true" />
                    Equipamentos casados com o cadastro
                  </p>
                  <ul className="space-y-0.5 text-xs text-foreground">
                    {analysis.match.assetMatches.map((asset) => (
                      <li key={asset.id}>
                        {asset.type} {asset.model} — série {asset.serialNumber}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
              {analysis && !analysis.match.clientMatch && (
                <div className="rounded-md border border-amber-300 bg-amber-50 p-2 text-xs">
                  <p className="flex items-center gap-1.5 font-semibold text-amber-700">
                    <AlertTriangle className="size-3.5" aria-hidden="true" />
                    Cliente ainda não cadastrado
                  </p>
                  <p className="mt-0.5 text-foreground">
                    Ao aprovar, o cadastro do cliente{parsed?.plantName ? ' e da planta' : ''} será
                    proposto já preenchido com os dados extraídos
                    {parsed?.cnpj ? ' (CNPJ ' + formatCnpj(parsed.cnpj) + ')' : ''} — revise antes
                    de gravar.
                  </p>
                </div>
              )}
              {analysis && analysis.match.clientMatch && !analysis.match.plantMatch && (
                <p className="text-xs text-amber-700">
                  Planta “{parsed?.plantName ?? 'não identificada'}” ainda não cadastrada para este
                  cliente — ao aprovar, o cadastro da planta será proposto já preenchido.
                </p>
              )}
              {analysis && analysis.match.assetUnmatched.length > 0 && (
                <p className="text-xs text-muted-foreground">
                  <FileText className="mr-1 inline size-3" aria-hidden="true" />
                  Sem casamento no cadastro: {analysis.match.assetUnmatched.join(', ')}. Você pode
                  selecioná-los manualmente no formulário.
                </p>
              )}

              {analysis && analysis.draft.activities.length > 0 && (
                <p className="text-xs text-foreground">
                  <span className="font-semibold text-[#4D7C0F]">Atividades sugeridas:</span>{' '}
                  {analysis.draft.activities.join(', ')}
                </p>
              )}
            </div>
          )}
        </div>

        {analysis?.draft.suggestedRegistration && !registrationDiscarded && (
          <SuggestedRegistrationPanel
            registration={analysis.draft.suggestedRegistration}
            onApproved={(data) => setApprovedClient(data)}
            onDiscard={() => setRegistrationDiscarded(true)}
          />
        )}
        {registrationDiscarded && (
          <p role="status" className="text-xs text-amber-700">
            Sugestão de cadastro descartada: a OS seguirá sem cliente novo gravado — selecione o
            cliente no cadastro depois, no formulário da OS.
          </p>
        )}

        <DialogFooter className="gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              reset()
              onOpenChange(false)
            }}
          >
            <X className="size-4" aria-hidden="true" />
            Cancelar
          </Button>
          <Button
            type="button"
            disabled={!rawText.trim()}
            onClick={() => setAnalyzed(true)}
            className={analyzed ? 'hidden' : ''}
          >
            <Sparkles className="size-4" aria-hidden="true" />
            Analisar texto
          </Button>
          {analyzed && (
            <Button type="button" disabled={registrationPending} onClick={handleApprove}>
              <Check className="size-4" aria-hidden="true" />
              Aprovar e usar na OS
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function Field({ label, value }: { label: string; value?: string }) {
  return (
    <div className="grid grid-cols-[minmax(8rem,auto)_1fr] gap-2">
      <dt className="font-medium text-[#4D7C0F]">{label}:</dt>
      <dd className={value ? 'font-medium text-foreground' : 'italic text-muted-foreground'}>
        {value || 'não identificado'}
      </dd>
    </div>
  )
}

function formatCnpj(cnpj?: string): string | undefined {
  if (!cnpj) return undefined
  const digits = cnpj.replace(/\D/g, '')
  if (digits.length !== 14) return cnpj
  return digits.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, '$1.$2.$3/$4-$5')
}
