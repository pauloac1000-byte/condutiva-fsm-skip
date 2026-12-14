import { useCallback, useEffect, useRef, useState } from 'react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { BackupSection } from '@/components/settings/BackupSection'
import { ImportacaoDadosSection } from '@/components/settings/ImportacaoDadosSection'
import { useToast } from '@/hooks/use-toast'
import {
  configService,
  type ConfigData,
  type SlaPrazos,
  type TestResult,
} from '@/services/configService'

const SLA_CAMPOS: Array<{ key: keyof SlaPrazos; label: string; hint?: string }> = [
  { key: 'Crítica', label: 'Crítica (Parada de produção)' },
  { key: 'Alta', label: 'Alta' },
  { key: 'Média', label: 'Média' },
  { key: 'Baixa', label: 'Baixa' },
]

function BotaoTeste({
  label,
  loading,
  resultado,
  onClick,
}: {
  label: string
  loading: boolean
  resultado: TestResult | null
  onClick: () => void
}) {
  return (
    <div className="space-y-1.5">
      <Button type="button" variant="outline" onClick={onClick} disabled={loading}>
        {loading ? 'Testando…' : label}
      </Button>
      {resultado && (
        <p
          className={
            resultado.ok
              ? 'text-sm font-medium text-green-700'
              : 'text-sm font-medium text-destructive'
          }
          role="status"
        >
          {resultado.mensagem}
        </p>
      )}
    </div>
  )
}

export default function ConfiguracoesPage() {
  const { toast } = useToast()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [nomeEmpresa, setNomeEmpresa] = useState('')
  const [sla, setSla] = useState<SlaPrazos>({ Baixa: 10, Média: 7, Alta: 3, Crítica: 1 })
  const [logoUrl, setLogoUrl] = useState<string | null>(null)
  const [logoFile, setLogoFile] = useState<File | null>(null)
  const [logoPreview, setLogoPreview] = useState<string | null>(null)
  const [logoRemovida, setLogoRemovida] = useState(false)
  const [smtpConfigurado, setSmtpConfigurado] = useState(false)
  const [mailTestResult, setMailTestResult] = useState<TestResult | null>(null)
  const [mailTesting, setMailTesting] = useState(false)
  const [aiTestResult, setAiTestResult] = useState<TestResult | null>(null)
  const [aiTesting, setAiTesting] = useState(false)
  const [slaTestResult, setSlaTestResult] = useState<TestResult | null>(null)
  const [slaTesting, setSlaTesting] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const carregar = useCallback(async () => {
    setLoading(true)
    try {
      const data = await configService.load()
      setNomeEmpresa(data.nomeEmpresa)
      setSla(data.sla)
      setLogoUrl(data.logoUrl)
      setSmtpConfigurado(data.smtpConfigurado)
      setLogoRemovida(false)
      setLogoFile(null)
      setLogoPreview(null)
    } catch (error) {
      toast({
        title: 'Falha ao carregar configurações',
        description: error instanceof Error ? error.message : 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setLoading(false)
    }
  }, [toast])

  useEffect(() => {
    void carregar()
  }, [carregar])

  const onLogoChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0] ?? null
    if (!file) return
    if (!file.type.startsWith('image/')) {
      toast({
        title: 'Arquivo inválido',
        description: 'Escolha uma imagem (PNG, JPG, WebP ou SVG, até 2 MB).',
        variant: 'destructive',
      })
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      toast({
        title: 'Imagem muito grande',
        description: 'O tamanho máximo é 2 MB.',
        variant: 'destructive',
      })
      return
    }
    setLogoFile(file)
    setLogoRemovida(false)
    if (logoPreview) URL.revokeObjectURL(logoPreview)
    setLogoPreview(URL.createObjectURL(file))
  }

  const removerLogo = () => {
    setLogoFile(null)
    setLogoRemovida(true)
    if (logoPreview) URL.revokeObjectURL(logoPreview)
    setLogoPreview(null)
    setLogoUrl(null)
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const salvar = async () => {
    setSaving(true)
    try {
      const data = await configService.save({ nomeEmpresa, sla, logoFile, logoRemovida })
      setNomeEmpresa(data.nomeEmpresa)
      setSla(data.sla)
      setLogoUrl(data.logoUrl)
      setSmtpConfigurado(data.smtpConfigurado)
      setLogoFile(null)
      setLogoRemovida(false)
      if (logoPreview) URL.revokeObjectURL(logoPreview)
      setLogoPreview(null)
      if (fileInputRef.current) fileInputRef.current.value = ''
      toast({ title: 'Configurações salvas.' })
    } catch (error) {
      toast({
        title: 'Falha ao salvar',
        description: error instanceof Error ? error.message : 'Tente novamente.',
        variant: 'destructive',
      })
    } finally {
      setSaving(false)
    }
  }

  const testarEmail = async () => {
    setMailTesting(true)
    setMailTestResult(null)
    try {
      const raw = (await import('@/lib/pocketbase/client')).default
      const resposta = (await raw.send('/backend/v1/condutiva/mail-test', {
        requestKey: null,
      })) as { ok?: unknown; erro?: unknown } | null
      if (resposta && resposta.ok === true) {
        setMailTestResult({
          ok: true,
          mensagem: `E-mail de teste enviado (${new Date().toLocaleTimeString('pt-BR')}).`,
        })
      } else {
        const erro = resposta && typeof resposta.erro === 'string' ? resposta.erro : ''
        setMailTestResult({
          ok: false,
          // O erro pode conter detalhes do SMTP; nunca exibimos host, usuário
          // ou senha — só um resumo curto e genérico do problema.
          mensagem: erro
            ? `Falha no envio: ${erro.replace(/(host|user|pass|senha)[^\s]*/gi, '***').slice(0, 160)}`
            : 'Falha no envio do e-mail de teste.',
        })
      }
    } catch {
      setMailTestResult({ ok: false, mensagem: 'Falha ao chamar o teste de e-mail.' })
    } finally {
      setMailTesting(false)
    }
  }

  const testarIa = async () => {
    setAiTesting(true)
    setAiTestResult(null)
    try {
      setAiTestResult(await configService.testarIa())
    } finally {
      setAiTesting(false)
    }
  }

  const testarSla = async () => {
    setSlaTesting(true)
    setSlaTestResult(null)
    try {
      setSlaTestResult(await configService.testarSla())
    } finally {
      setSlaTesting(false)
    }
  }

  if (loading) {
    return (
      <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-8" aria-busy="true">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-56 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  const logoExibida = logoPreview ?? logoUrl

  return (
    <div className="mx-auto w-full max-w-3xl space-y-4 px-4 py-8">
      <header>
        <h1 className="text-2xl font-semibold tracking-tight">Configurações</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          O essencial para o Gestor: dados da empresa, prazos de SLA e status das integrações.
        </p>
      </header>

      {/* ------------------------- Empresa ------------------------- */}
      <Card>
        <CardHeader>
          <CardTitle>Empresa</CardTitle>
          <CardDescription>Nome e logo exibidos no sistema.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="nome-empresa">Nome da empresa</Label>
            <Input
              id="nome-empresa"
              value={nomeEmpresa}
              onChange={(e) => setNomeEmpresa(e.target.value)}
              autoComplete="organization"
              placeholder="Condutiva"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="logo-empresa">Logo</Label>
            <div className="flex flex-wrap items-center gap-3">
              {logoExibida ? (
                <img
                  src={logoExibida}
                  alt="Logo da empresa"
                  className="h-14 w-14 rounded border border-border bg-white object-contain p-1"
                  width={56}
                  height={56}
                />
              ) : (
                <div
                  className="flex h-14 w-14 items-center justify-center rounded border border-dashed border-border text-xs text-muted-foreground"
                  aria-hidden="true"
                >
                  sem logo
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Escolher imagem
                </Button>
                {logoExibida && (
                  <Button type="button" variant="ghost" size="sm" onClick={removerLogo}>
                    Remover
                  </Button>
                )}
              </div>
            </div>
            <Input
              ref={fileInputRef}
              id="logo-empresa"
              type="file"
              accept="image/png,image/jpeg,image/webp,image/svg+xml"
              className="hidden"
              onChange={onLogoChange}
            />
            <p className="text-xs text-muted-foreground">PNG, JPG, WebP ou SVG — até 2 MB.</p>
          </div>
        </CardContent>
      </Card>

      {/* --------------------------- SLA --------------------------- */}
      <Card>
        <CardHeader>
          <CardTitle>SLA</CardTitle>
          <CardDescription>
            Prazo de atendimento (em dias) por prioridade — usado ao criar OS novas.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {SLA_CAMPOS.map((campo) => (
            <div key={campo.key} className="grid grid-cols-[1fr_auto] items-center gap-4">
              <Label htmlFor={`sla-${campo.key}`}>{campo.label}</Label>
              <div className="flex items-center gap-2">
                <Input
                  id={`sla-${campo.key}`}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={365}
                  className="w-24 text-right"
                  value={sla[campo.key]}
                  onChange={(e) =>
                    setSla((prev) => ({ ...prev, [campo.key]: Number(e.target.value) || 0 }))
                  }
                />
                <span className="text-sm text-muted-foreground">dias</span>
              </div>
            </div>
          ))}
        </CardContent>
        <CardFooter className="flex flex-col items-stretch gap-3 border-t pt-4 sm:flex-row sm:items-center sm:justify-between">
          <BotaoTeste
            label="Testar SLA"
            loading={slaTesting}
            resultado={slaTestResult}
            onClick={testarSla}
          />
        </CardFooter>
      </Card>

      {/* ----------------------- Integrações ----------------------- */}
      <Card>
        <CardHeader>
          <CardTitle>Integrações</CardTitle>
          <CardDescription>
            Estado das integrações. Por segurança, a tela nunca mostra senha ou chave de API.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div>
              <p className="text-sm font-medium">E-mail (SMTP)</p>
              <p className="text-xs text-muted-foreground">
                {smtpConfigurado
                  ? 'Configurado no servidor.'
                  : 'Não configurado — os e-mails do sistema não serão entregues.'}
              </p>
            </div>
            <span
              className={
                smtpConfigurado
                  ? 'rounded-full bg-green-100 px-2 py-0.5 text-xs font-medium text-green-800'
                  : 'rounded-full bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800'
              }
            >
              {smtpConfigurado ? 'Configurado' : 'Não configurado'}
            </span>
          </div>

          <div className="flex items-center justify-between gap-4 rounded-lg border p-3">
            <div>
              <p className="text-sm font-medium">Assistente IA (agente assistente-os)</p>
              <p className="text-xs text-muted-foreground">
                {aiTestResult
                  ? aiTestResult.mensagem
                  : 'Agente nativo do Skip Cloud usado pelo Assistente em todas as telas.'}
              </p>
            </div>
            <BotaoTeste label="Testar IA" loading={aiTesting} resultado={null} onClick={testarIa} />
          </div>

          <div className="rounded-lg border p-3">
            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium">Enviar e-mail de teste</p>
                <p className="text-xs text-muted-foreground">
                  Envia uma mensagem real para o e-mail do sistema e mostra o resultado.
                </p>
              </div>
              <BotaoTeste
                label="Enviar e-mail de teste"
                loading={mailTesting}
                resultado={mailTestResult}
                onClick={testarEmail}
              />
            </div>
          </div>
        </CardContent>
      </Card>

      {/* -------------------- Importação de dados -------------------- */}
      <ImportacaoDadosSection />

      {/* --------------------- Backup completo --------------------- */}
      <BackupSection />

      <div className="flex justify-end gap-2 pb-6">
        <Button type="button" variant="outline" onClick={() => void carregar()} disabled={saving}>
          Descartar
        </Button>
        <Button type="button" onClick={salvar} disabled={saving}>
          {saving ? 'Salvando…' : 'Salvar configurações'}
        </Button>
      </div>
    </div>
  )
}
