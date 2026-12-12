/**
 * Painel "Execução offline" do diálogo de Detalhes da OS.
 *
 * O técnico executa a OS seguindo o checklist do tipo de serviço, passo a
 * passo: passos que exigem foto e/ou medição não podem ser marcados como
 * concluídos sem a evidência anexada. Fotos antes e depois são obrigatórias
 * para concluir, cada uma exibindo data e hora. Causa raiz e solução aplicada
 * são escolhidos em lista de opções e complementados com texto livre.
 * Tudo é gravado localmente via offlineService.saveOffline e enviado depois
 * pela fila de sincronização. Nada muda status: o envio usa apenas
 * registerExecution e setDeliverableChecked, como no fluxo online.
 */
import { useEffect, useMemo, useRef, useState } from 'react'
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Loader2,
  PenLine,
  Ruler,
  Stethoscope,
  Wrench,
  WifiOff,
} from 'lucide-react'

import { SignaturePad } from '@/components/SignaturePad'
import { captureLocation } from '@/services/acceptanceRules'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { useOfflineSync } from '@/hooks/useOfflineSync'
import { SYNC_KIND_LABELS, offlineService } from '@/services/offlineService'
import type { DownloadedOrder } from '@/services/offlineDb'
import { stepsFromBundle } from '@/pages/OrderOfflineSteps'
import { ExecutionStepItem, StepPhotoField, type StepPhoto } from '@/pages/OrderExecutionStep'

interface OfflineItemState {
  localId: string
  kind: keyof typeof SYNC_KIND_LABELS
  label: string
  savedAt: string
}

/** Opções fixas de causa raiz (lista + texto livre complementar). */
const ROOT_CAUSE_OPTIONS = [
  'Falta de ajuste',
  'Desgaste',
  'Falha elétrica',
  'Falha de comunicação',
  'Configuração incorreta',
  'Falta de limpeza',
  'Peça defeituosa',
  'Erro de operação',
  'Outro',
] as const

const SOLUTION_OPTIONS = ROOT_CAUSE_OPTIONS

/** Foto da OS obrigatória para concluir: antes ou depois do serviço. */
interface RequiredOrderPhoto extends StepPhoto {
  id: 'antes' | 'depois'
  label: string
  dataUrl: string
}

export function OfflineExecutionPanel({
  orderId,
  onSynced,
}: {
  orderId: string
  onSynced?: () => void
}) {
  const { toast } = useToast()
  const { online, pendingCount, pendingItems, syncNow, refreshCount } = useOfflineSync()
  const [bundle, setBundle] = useState<DownloadedOrder | null>(null)
  const [loaded, setLoaded] = useState(false)
  const [saving, setSaving] = useState<string | null>(null)
  const [savedItems, setSavedItems] = useState<OfflineItemState[]>([])
  const [measurement, setMeasurement] = useState('')
  const [laudoText, setLaudoText] = useState('')
  const [relatorioText, setRelatorioText] = useState('')

  const [stepMeasurements, setStepMeasurements] = useState<Record<string, string>>({})
  const [stepPhotos, setStepPhotos] = useState<Record<string, StepPhoto>>({})
  const [completedSteps, setCompletedSteps] = useState<string[]>([])
  const [orderPhotos, setOrderPhotos] = useState<Record<'antes' | 'depois', RequiredOrderPhoto>>(
    () => ({
      antes: {
        id: 'antes',
        label: 'Foto "antes" do serviço',
        dataUrl: '',
        name: '',
        savedAt: '',
      },
      depois: {
        id: 'depois',
        label: 'Foto "depois" do serviço',
        dataUrl: '',
        name: '',
        savedAt: '',
      },
    }),
  )
  const [rootCause, setRootCause] = useState<string>('')
  const [rootCauseNote, setRootCauseNote] = useState('')
  const [solution, setSolution] = useState<string>('')
  const [solutionNote, setSolutionNote] = useState('')
  const [aceiteSignature, setAceiteSignature] = useState<string | null>(null)
  const [aceiteConsiderations, setAceiteConsiderations] = useState('')
  const [aceiteSignerName, setAceiteSignerName] = useState('')
  const [aceiteSignerRole, setAceiteSignerRole] = useState('')
  const [aceiteReservations, setAceiteReservations] = useState('')

  /** Localização do aparelho (GPS); vazia quando negada/indisponível — não bloqueia. */
  async function captureOfflineLocation(): Promise<{ latitude?: number; longitude?: number }> {
    const location = await captureLocation()
    return location.available ? { latitude: location.latitude, longitude: location.longitude } : {}
  }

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
      // Passos já salvos offline nesta rodada voltam marcados como concluídos.
      setCompletedSteps((prev) => {
        const restored = items
          .filter((item) => item.orderId === orderId && item.kind === 'checklist')
          .map((item) => String(item.payload.stepId ?? ''))
          .filter(Boolean)
        return Array.from(new Set([...prev, ...restored]))
      })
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

  /** Passos obrigatórios (com evidência) ainda não concluídos. */
  const pendingRequiredSteps = steps.filter(
    (step) => (step.requirePhoto || step.requireMeasurement) && !completedSteps.includes(step.id),
  )

  /** Faltas que bloqueiam a conclusão da execução. */
  function completionBlockers(): string[] {
    const blockers: string[] = []
    if (!orderPhotos.antes.savedAt) blockers.push('foto "antes" do serviço')
    if (!orderPhotos.depois.savedAt) blockers.push('foto "depois" do serviço')
    for (const step of pendingRequiredSteps) {
      const needs: string[] = []
      if (step.requirePhoto && !stepPhotos[step.id]) needs.push('foto')
      if (step.requireMeasurement && (stepMeasurements[step.id] ?? '').trim() === '')
        needs.push('valor de medição')
      blockers.push(`passo ${step.text} (${needs.join(' e ')})`)
    }
    return blockers
  }

  function handleStepComplete(stepId: string, label: string) {
    const payload: Record<string, unknown> = { stepId }
    if (stepPhotos[stepId]) {
      payload.photoName = stepPhotos[stepId].name
      payload.photoTakenAt = stepPhotos[stepId].savedAt
    }
    if (stepMeasurements[stepId]) payload.measurement = stepMeasurements[stepId]
    setCompletedSteps((prev) => (prev.includes(stepId) ? prev : [...prev, stepId]))
    void handleSave(stepId, 'checklist', `Passo: ${label}`, payload)
  }

  async function handleOrderPhoto(id: 'antes' | 'depois', file: File) {
    const dataUrl = await fileToDataUrlSafe(file)
    if (dataUrl) {
      setOrderPhotos((prev) => ({
        ...prev,
        [id]: { ...prev[id], dataUrl, name: file.name, savedAt: new Date().toISOString() },
      }))
    }
  }

  function handleCompleteExecution() {
    const blockers = completionBlockers()
    if (blockers.length > 0) {
      toast({
        title: 'Execução incompleta',
        description: `Para concluir, falta: ${blockers.join('; ')}.`,
        variant: 'destructive',
      })
      return
    }
    void (async () => {
      for (const id of ['antes', 'depois'] as const) {
        const photo = orderPhotos[id]
        await handleSave(`foto-${id}`, 'foto', `${photo.label} (${formatStamp(photo.savedAt)})`, {
          photoKind: id,
          name: photo.name,
          takenAt: photo.savedAt,
        })
      }
      // Causa raiz e solução aplicada vão com a execução (opção + texto livre).
      await handleSave('causa-raiz', 'relatorio', 'Causa raiz e solução aplicada', {
        rootCause,
        rootCauseNote: rootCauseNote.trim(),
        solution,
        solutionNote: solutionNote.trim(),
        text:
          `Causa raiz: ${rootCause}${rootCauseNote.trim() ? ` — ${rootCauseNote.trim()}` : ''}. ` +
          `Solução aplicada: ${solution}${solutionNote.trim() ? ` — ${solutionNote.trim()}` : ''}.`,
      })
      // Registro de execução: ao sincronizar, chama orderService.registerExecution
      // (a OS vai para "Concluída" com validação pendente — selo "Validada" depois).
      await handleSave('checkin-execucao', 'checkin', 'Registro de execução', {
        rootCause,
        rootCauseNote: rootCauseNote.trim(),
        solution,
        solutionNote: solutionNote.trim(),
        stepsCompleted: completedSteps.length,
      })
    })()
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
            <h4 className="text-sm font-semibold text-foreground">
              Checklist do tipo de serviço ({completedSteps.length}/{steps.length} concluídos)
            </h4>
            <ol className="space-y-3">
              {steps.map((step, index) => (
                <ExecutionStepItem
                  key={step.id}
                  step={step}
                  index={index}
                  measurement={stepMeasurements[step.id] ?? ''}
                  photo={stepPhotos[step.id]}
                  completed={completedSteps.includes(step.id)}
                  saving={saving === step.id}
                  onMeasurementChange={(value) =>
                    setStepMeasurements((prev) => ({ ...prev, [step.id]: value }))
                  }
                  onPhotoSelect={(file) => {
                    const savedAt = new Date().toISOString()
                    setStepPhotos((prev) => ({ ...prev, [step.id]: { name: file.name, savedAt } }))
                    // A foto do passo também vai para a fila (evidência anexada).
                    void handleSave(
                      `${step.id}-foto`,
                      'foto',
                      `Foto do passo: ${step.text}`,
                      {
                        stepId: step.id,
                        photoName: file.name,
                        takenAt: savedAt,
                      },
                      file,
                    )
                  }}
                  onComplete={() => handleStepComplete(step.id, step.text)}
                />
              ))}
            </ol>
          </section>
        )}

        <section className="space-y-3" aria-label="Fotos antes e depois">
          <h4 className="text-sm font-semibold text-foreground">Fotos antes e depois</h4>
          <div className="grid gap-3 sm:grid-cols-2">
            {(['antes', 'depois'] as const).map((id) => {
              const photo = orderPhotos[id]
              return (
                <div key={id} className="rounded-md border p-3 space-y-2">
                  {photo.dataUrl ? (
                    <img
                      src={photo.dataUrl}
                      alt={`${photo.label} capturada em ${formatStamp(photo.savedAt)}`}
                      className="aspect-video w-full rounded-md object-cover"
                    />
                  ) : (
                    <div
                      className="flex aspect-video w-full items-center justify-center rounded-md border border-dashed border-border bg-muted/40 text-xs text-muted-foreground"
                      aria-hidden="true"
                    >
                      Sem foto anexada
                    </div>
                  )}
                  <StepPhotoField
                    id={`off-foto-${id}`}
                    label={photo.label}
                    photo={photo}
                    onPhotoSelect={(file) => void handleOrderPhoto(id, file)}
                  />
                </div>
              )
            })}
          </div>
        </section>

        <section className="space-y-3" aria-label="Causa raiz e solução aplicada">
          <h4 className="text-sm font-semibold text-foreground">Causa raiz e solução aplicada</h4>
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="off-causa-raiz">Causa raiz</Label>
              <Select value={rootCause} onValueChange={setRootCause}>
                <SelectTrigger id="off-causa-raiz" className="w-full">
                  <SelectValue placeholder="Selecione a causa raiz" />
                </SelectTrigger>
                <SelectContent>
                  {ROOT_CAUSE_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Textarea
                id="off-causa-raiz-nota"
                placeholder="Complemento livre da causa raiz (opcional)…"
                value={rootCauseNote}
                onChange={(event) => setRootCauseNote(event.target.value)}
                rows={2}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="off-solucao">Solução aplicada</Label>
              <Select value={solution} onValueChange={setSolution}>
                <SelectTrigger id="off-solucao" className="w-full">
                  <SelectValue placeholder="Selecione a solução aplicada" />
                </SelectTrigger>
                <SelectContent>
                  {SOLUTION_OPTIONS.map((option) => (
                    <SelectItem key={option} value={option}>
                      {option}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <Textarea
                id="off-solucao-nota"
                placeholder="Complemento livre da solução (opcional)…"
                value={solutionNote}
                onChange={(event) => setSolutionNote(event.target.value)}
                rows={2}
              />
            </div>
          </div>
        </section>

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

        <section className="space-y-2" aria-label="Aceite do cliente assinado">
          <Label>Aceite do cliente (assinatura direta)</Label>
          <p className="text-xs text-muted-foreground">
            O aceite assinado é gravado com data, hora e localização do aparelho e enviado quando a
            conexão voltar. Sem assinatura, registre o aceite por e-mail no diálogo da OS.
          </p>
          <div className="space-y-1.5">
            <Label htmlFor="off-aceite-consideracoes">Considerações do cliente</Label>
            <Textarea
              id="off-aceite-consideracoes"
              placeholder="Observações do cliente sobre o serviço executado…"
              value={aceiteConsiderations}
              onChange={(event) => setAceiteConsiderations(event.target.value)}
            />
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="off-aceite-nome">Nome</Label>
              <Input
                id="off-aceite-nome"
                value={aceiteSignerName}
                onChange={(event) => setAceiteSignerName(event.target.value)}
                placeholder="Quem assina"
                autoComplete="off"
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="off-aceite-cargo">Cargo/Função</Label>
              <Input
                id="off-aceite-cargo"
                value={aceiteSignerRole}
                onChange={(event) => setAceiteSignerRole(event.target.value)}
                placeholder="Ex.: Supervisor de produção"
                autoComplete="off"
              />
            </div>
          </div>
          <div className="space-y-1.5">
            <Label>Assinatura</Label>
            <SignaturePad onChange={setAceiteSignature} disabled={saving === 'aceite'} />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="off-aceite-ressalvas">Ressalvas (opcional)</Label>
            <Textarea
              id="off-aceite-ressalvas"
              placeholder="Ex.: aceito mediante reposição do sensor X até 15/06…"
              value={aceiteReservations}
              onChange={(event) => setAceiteReservations(event.target.value)}
            />
          </div>
          <Button
            type="button"
            size="sm"
            variant="secondary"
            disabled={
              saving === 'aceite' ||
              !aceiteSignature ||
              aceiteSignerName.trim() === '' ||
              aceiteSignerRole.trim() === ''
            }
            onClick={async () => {
              const location = await captureOfflineLocation()
              await handleSave(
                'aceite',
                'aceite',
                'Aceite do cliente (assinado)',
                {
                  method: 'assinatura',
                  considerations: aceiteConsiderations.trim() || undefined,
                  signerName: aceiteSignerName.trim(),
                  signerRole: aceiteSignerRole.trim(),
                  signatureDataUrl: aceiteSignature,
                  reservations: aceiteReservations.trim() || undefined,
                  capturedAt: new Date().toISOString(),
                  ...location,
                },
                undefined,
              )
              setAceiteSignature(null)
              setAceiteConsiderations('')
              setAceiteSignerName('')
              setAceiteSignerRole('')
              setAceiteReservations('')
            }}
          >
            {saving === 'aceite' ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <PenLine className="h-4 w-4" aria-hidden />
            )}
            Salvar aceite assinado
          </Button>
        </section>

        <section className="space-y-3 rounded-md border p-3" aria-label="Concluir execução">
          <h4 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <Wrench className="h-4 w-4 text-[#4D7C0F]" aria-hidden />
            Concluir execução
          </h4>
          {!rootCause.trim() || !solution.trim() ? (
            <p role="status" className="text-xs font-medium text-amber-700">
              <AlertTriangle className="mr-1 inline h-3.5 w-3.5" aria-hidden />
              Para concluir, selecione a causa raiz e a solução aplicada.
            </p>
          ) : null}
          <Button
            type="button"
            className="w-full sm:w-auto"
            disabled={saving !== null}
            onClick={handleCompleteExecution}
          >
            {saving !== null ? (
              <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
            ) : (
              <Stethoscope className="h-4 w-4" aria-hidden />
            )}
            Concluir execução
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
                void (async () => {
                  const result = await syncNow()
                  if (result.synced > 0) onSynced?.()
                })()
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

function formatStamp(iso: string): string {
  return new Date(iso).toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
}

/** Lê o arquivo como dataURL; vazio quando a leitura falha (não bloqueia). */
async function fileToDataUrlSafe(file: File): Promise<string> {
  try {
    const { fileToDataUrl } = await import('@/services/offlineDb')
    return await fileToDataUrl(file)
  } catch {
    return ''
  }
}
