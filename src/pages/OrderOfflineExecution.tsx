/**
 * Painel "Execução offline" do diálogo de Detalhes da OS.
 *
 * Quando a OS foi baixada para o aparelho (botão "Baixar OS da semana" em
 * Ordens), o técnico preenche aqui checklist (com passos que exigem foto e/ou
 * medição), medições, fotos, laudo, relatório e evidência de aceite — tudo
 * gravado localmente via offlineService.saveOffline e enviado depois pela
 * fila de sincronização. Nada muda status: o envio usa apenas
 * registerExecution e setDeliverableChecked, como no fluxo online.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, CloudUpload, Loader2, Paperclip, Ruler, WifiOff } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { useOfflineSync } from '@/hooks/useOfflineSync'
import { SYNC_KIND_LABELS, offlineService } from '@/services/offlineService'
import type { DownloadedOrder } from '@/services/offlineDb'
import { stepsFromBundle } from '@/pages/OrderOfflineSteps'

interface OfflineItemState {
  localId: string
  kind: keyof typeof SYNC_KIND_LABELS
  label: string
  savedAt: string
}

export function OfflineExecutionPanel({ orderId }: { orderId: string }) {
  const { toast } = useToast()
  const { online, pendingCount, pendingItems, syncNow, refreshCount } = useOfflineSync()
  const [bundle, setBundle] = useState<DownloadedOrder | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState<string | null>(null)
  const [savedItems, setSavedItems] = useState<OfflineItemState[]>([])
  const [measurement, setMeasurement] = useState('')
  const [laudoText, setLaudoText] = useState('')
  const [relatorioText, setRelatorioText] = useState('')
  const [aceiteName, setAceiteName] = useState('')
  const [stepMeasurements, setStepMeasurements] = useState<Record<string, string>>({})
  const [stepPhotos, setStepPhotos] = useState<Record<string, string>>({})
  const photoInputs = useRef<Record<string, HTMLInputElement | null>>({})
  const aceiteInput = useRef<HTMLInputElement | null>(null)

  const steps = useMemo(() => (bundle ? stepsFromBundle(bundle) : []), [bundle])

  useEffect(() => {
    let active = true
    void (async () => {
      const downloaded = await offlineService.getDownloaded(orderId)
      if (!active) return
      setBundle(downloaded ?? null)
      setLoaded(true)
    })()
    return () => {
      active = false
    }
  }, [orderId])

  // Itens desta OS ainda pendentes de envio: reflete a fila real do aparelho
  // (e reage quando o contador do cabeçalho muda, ex. após sincronizar).
  useEffect(() => {
    let active = true
    void (async () => {
      const items = await offlineService.listPending()
      if (!active) return
      setSavedItems(
        items
          .filter((item) => item.orderId === orderId)
          .map((item) => ({
            localId: item.id,
            kind: item.kind,
            label: SYNC_KIND_LABELS[item.kind],
            savedAt: formatHour(item.savedAt),
          })),
      )
    })()
    return () => {
      active = false
    }
  }, [orderId, pendingCount, pendingItems])

  async function handleSave(
    key: string,
    kind: keyof typeof SYNC_KIND_LABELS,
    label: string,
    payload: Record<string, unknown>,
    photoFile?: File,
  ) {
    setSaving(key)
    try {
      await offlineService.saveOffline(orderId, kind, payload, photoFile)
      // Pós-save: contador do cabeçalho sobe e, com sinal, sincroniza logo.
      await refreshCount()
      if (offlineService.isOnline()) void syncNow({ silent: true })
      setSavedItems((prev) => [
        ...prev.filter((item) => item.localId !== key),
        { localId: key, kind, label, savedAt: formatHour(new Date().toISOString()) },
      ])
      toast({
        title: 'Salvo no aparelho',
        description: `${label} gravado offline; envio quando houver conexão.`,
      })
    } catch (error) {
      toast({
        title: 'Não foi possível salvar offline',
        description: error instanceof Error ? error.message : 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setSaving(null)
    }
  }

  if (!loaded) return null

  if (!bundle) {
    return (
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <WifiOff className="h-4 w-4 text-primary" aria-hidden />
            Execução offline
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground">
          Esta OS ainda não foi baixada para o aparelho. Use o botão "Baixar OS da semana" na página
          de Ordens de Serviço para habilitar o preenchimento sem internet.
        </CardContent>
      </Card>
    )
  }

  const hasSteps = steps.length > 0

  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between space-y-0">
        <CardTitle className="flex items-center gap-2 text-base">
          <WifiOff className="h-4 w-4 text-primary" aria-hidden />
          Execução offline
        </CardTitle>
        <Badge variant="outline" className="gap-1 text-[#4D7C0F]">
          <CheckCircle2 className="h-3 w-3" aria-hidden /> Disponível offline
        </Badge>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-xs text-muted-foreground">
          Preencha sem internet: tudo é gravado no aparelho e enviado automaticamente quando a
          conexão voltar. Itens aguardando envio aparecem como "salvo no aparelho / pendente de
          envio".
        </p>

        {hasSteps && (
          <section className="space-y-3" aria-label="Checklist de execução">
            <h4 className="text-sm font-semibold text-foreground">Checklist de execução</h4>
            <ul className="space-y-3">
              {steps.map((step) => (
                <li key={step.id} className="rounded-md border p-3 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <Label htmlFor={`off-step-${step.id}`} className="text-sm font-normal">
                      {step.text}
                    </Label>
                    <div className="flex gap-1">
                      {step.requirePhoto && (
                        <Badge variant="secondary" className="gap-1 text-xs">
                          <Paperclip className="h-3 w-3" aria-hidden /> foto
                        </Badge>
                      )}
                      {step.requireMeasurement && (
                        <Badge variant="secondary" className="gap-1 text-xs">
                          <Ruler className="h-3 w-3" aria-hidden /> medição
                        </Badge>
                      )}
                    </div>
                  </div>
                  {step.requireMeasurement && (
                    <Input
                      id={`off-step-${step.id}-medicao`}
                      inputMode="decimal"
                      placeholder="Medição/leitura registrada"
                      value={stepMeasurements[step.id] ?? ''}
                      onChange={(event) =>
                        setStepMeasurements((prev) => ({
                          ...prev,
                          [step.id]: event.target.value,
                        }))
                      }
                    />
                  )}
                  {step.requirePhoto && (
                    <>
                      <input
                        ref={(el) => {
                          photoInputs.current[step.id] = el
                        }}
                        id={`off-step-${step.id}-foto`}
                        type="file"
                        accept="image/*"
                        className="sr-only"
                        onChange={async (event) => {
                          const file = event.target.files?.[0]
                          if (!file) return
                          setStepPhotos((prev) => ({ ...prev, [step.id]: file.name }))
                        }}
                      />
                      <div className="flex items-center gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => photoInputs.current[step.id]?.click()}
                        >
                          Anexar foto
                        </Button>
                        {stepPhotos[step.id] && (
                          <span className="text-xs text-muted-foreground">
                            {stepPhotos[step.id]}
                          </span>
                        )}
                      </div>
                    </>
                  )}
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={
                      saving === step.id || (!step.requireMeasurement && !step.requirePhoto)
                    }
                    onClick={async () => {
                      const payload: Record<string, unknown> = { stepId: step.id }
                      if (step.requireMeasurement)
                        payload.measurement = stepMeasurements[step.id] ?? ''
                      await handleSave(step.id, 'checklist', `Passo: ${step.text}`, payload)
                    }}
                  >
                    {saving === step.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
                    ) : (
                      <CheckCircle2 className="h-4 w-4" aria-hidden />
                    )}
                    Concluir passo
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="space-y-2" aria-label="Medição geral">
          <Label htmlFor="off-medicao">Medição/leitura geral</Label>
          <div className="flex gap-2">
            <Input
              id="off-medicao"
              inputMode="decimal"
              placeholder="Ex.: 12,4% de umidade"
              value={measurement}
              onChange={(event) => setMeasurement(event.target.value)}
            />
            <Button
              type="button"
              variant="secondary"
              disabled={saving === 'medicao' || measurement.trim() === ''}
              onClick={async () => {
                await handleSave('medicao', 'medicao', 'Medição', {
                  measurement: measurement.trim(),
                })
                setMeasurement('')
              }}
            >
              {saving === 'medicao' ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Ruler className="h-4 w-4" aria-hidden />
              )}
              Salvar
            </Button>
          </div>
        </section>

        <section className="space-y-2" aria-label="Laudo">
          <Label htmlFor="off-laudo">Laudo de calibração</Label>
          <Textarea
            id="off-laudo"
            placeholder="Resultado do laudo..."
            value={laudoText}
            onChange={(event) => setLaudoText(event.target.value)}
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={saving === 'laudo' || laudoText.trim() === ''}
            onClick={async () => {
              await handleSave('laudo', 'laudo', 'Laudo', { text: laudoText.trim() })
              setLaudoText('')
            }}
          >
            {saving === 'laudo' ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <CheckCircle2 className="h-4 w-4" aria-hidden />
            )}
            Salvar laudo
          </Button>
        </section>

        <section className="space-y-2" aria-label="Relatório de serviço">
          <Label htmlFor="off-relatorio">Relatório de serviço</Label>
          <Textarea
            id="off-relatorio"
            placeholder="Descrição do trabalho executado..."
            value={relatorioText}
            onChange={(event) => setRelatorioText(event.target.value)}
          />
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={saving === 'relatorio' || relatorioText.trim() === ''}
            onClick={async () => {
              await handleSave('relatorio', 'relatorio', 'Relatório', {
                text: relatorioText.trim(),
              })
              setRelatorioText('')
            }}
          >
            {saving === 'relatorio' ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <CheckCircle2 className="h-4 w-4" aria-hidden />
            )}
            Salvar relatório
          </Button>
        </section>

        <section className="space-y-2" aria-label="Evidência de aceite do cliente">
          <Label htmlFor="off-aceite">Evidência de aceite do cliente</Label>
          <input
            ref={aceiteInput}
            id="off-aceite"
            type="file"
            accept="image/*"
            className="sr-only"
            onChange={async (event) => {
              const file = event.target.files?.[0]
              if (!file) return
              setAceiteName(file.name)
            }}
          />
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => aceiteInput.current?.click()}
            >
              Anexar assinatura/foto
            </Button>
            {aceiteName && <span className="text-xs text-muted-foreground">{aceiteName}</span>}
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={saving === 'aceite' || !aceiteName}
            onClick={async () => {
              const file = aceiteInput.current?.files?.[0]
              if (!file) return
              await handleSave('aceite', 'aceite', 'Aceite do cliente', {}, file)
              setAceiteName('')
            }}
          >
            {saving === 'aceite' ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <CheckCircle2 className="h-4 w-4" aria-hidden />
            )}
            Salvar aceite
          </Button>
        </section>

        {savedItems.length > 0 && (
          <section className="space-y-2" aria-label="Itens salvos no aparelho">
            <h4 className="text-sm font-semibold text-foreground">Salvos neste aparelho</h4>
            <ul className="space-y-1">
              {savedItems.map((item) => (
                <li
                  key={item.localId}
                  className="flex items-center justify-between gap-2 rounded-md border px-3 py-2 text-sm"
                >
                  <span className="text-foreground">{item.label}</span>
                  <span className="flex items-center gap-2 text-xs text-muted-foreground">
                    salvo no aparelho {item.savedAt}
                    <Badge variant="outline" className="text-xs">
                      pendente de envio
                    </Badge>
                  </span>
                </li>
              ))}
            </ul>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="gap-2"
              disabled={!online || pendingCount === 0}
              onClick={() => {
                void syncNow()
              }}
            >
              <CloudUpload className="h-4 w-4" aria-hidden />
              Enviar agora ({pendingCount})
            </Button>
          </section>
        )}
      </CardContent>
    </Card>
  )
}

function formatHour(iso: string): string {
  return new Date(iso).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
}
