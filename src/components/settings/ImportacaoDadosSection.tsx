/**
 * Seção "Importação de dados" da tela Configurações (só Gestor).
 *
 * NADA aqui grava no banco: os modelos CSV são gerados no navegador
 * (Blob + download) e o PDF de OS é extraído e mostrado na tela, com
 * aviso claro de que a importação efetiva é uma rodada futura.
 */

import { useCallback, useRef, useState } from 'react'

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { useToast } from '@/hooks/use-toast'
import { Download, FileText, Loader2, Trash2, Upload } from 'lucide-react'

import { csvDoModelo, MODELOS_CSV, type CsvModelo } from '@/services/importModels'
import { extrairOsDePdf, type OsExtraida } from '@/services/importService'

/** Um campo do formulário de leitura/edição da OS extraída. */
type CampoExtraido = {
  key: keyof OsExtraida
  rotulo: string
  /** true = textarea (escopo), false = input de texto. */
  longo?: boolean
}

const CAMPOS_OS: CampoExtraido[] = [
  { key: 'numero', rotulo: 'Número da OS (ex.: OS 3060)' },
  { key: 'fantasia', rotulo: 'Nome de fantasia' },
  { key: 'nome', rotulo: 'Razão social' },
  { key: 'endereco', rotulo: 'Endereço' },
  { key: 'cidadeUf', rotulo: 'Cidade / UF' },
  { key: 'cep', rotulo: 'CEP' },
  { key: 'telefone', rotulo: 'Telefone' },
  { key: 'email', rotulo: 'E-mail de contato (se houver)' },
  { key: 'tecnico', rotulo: 'Técnico responsável' },
  { key: 'dataAbertura', rotulo: 'Data de abertura' },
  { key: 'previsaoEntrega', rotulo: 'Previsão de entrega' },
  { key: 'tipoOsSugerido', rotulo: 'Tipo de OS (sugerido)' },
  { key: 'escopo', rotulo: 'Escopo do serviço', longo: true },
]

function baixar(modelo: CsvModelo) {
  const csv = csvDoModelo(modelo)
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = modelo.arquivo
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  URL.revokeObjectURL(url)
}

export function ImportacaoDadosSection() {
  const { toast } = useToast()
  const pdfInputRef = useRef<HTMLInputElement>(null)
  const [pdfNome, setPdfNome] = useState('')
  const [extraindo, setExtraindo] = useState(false)
  const [extraida, setExtraida] = useState<OsExtraida | null>(null)
  const [erroPdf, setErroPdf] = useState('')

  const aoSelecionarPdf = useCallback(
    async (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0]
      if (!file) return
      if (!file.type.includes('pdf') && !file.name.toLowerCase().endsWith('.pdf')) {
        toast({
          title: 'Arquivo inválido',
          description: 'Escolha um arquivo PDF.',
          variant: 'destructive',
        })
        event.target.value = ''
        return
      }
      setExtraindo(true)
      setErroPdf('')
      setExtraida(null)
      try {
        const { extraida: resultado, erro } = await extrairOsDePdf(file)
        if (resultado) {
          setExtraida(resultado)
          setPdfNome(file.name)
        } else {
          setErroPdf(erro ?? 'Falha ao extrair os dados do PDF.')
        }
      } catch {
        setErroPdf('Falha inesperada ao ler o PDF. Tente novamente.')
      } finally {
        setExtraindo(false)
        event.target.value = ''
      }
    },
    [toast],
  )

  const limpar = () => {
    setExtraida(null)
    setPdfNome('')
    setErroPdf('')
    if (pdfInputRef.current) pdfInputRef.current.value = ''
  }

  const atualizarCampo = (key: keyof OsExtraida, valor: string) => {
    setExtraida((prev) => (prev ? { ...prev, [key]: valor } : prev))
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>Importação de dados</h2>
        </CardTitle>
        <CardDescription>
          Modelos de planilha para preencher com os dados reais e leitura de PDF de OS. Nada é
          gravado automaticamente: os modelos servem para a importação futura.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* ------------------ Modelos CSV ------------------ */}
        <div className="space-y-3">
          <p className="text-sm font-medium">Modelos de planilha (CSV)</p>
          <p className="text-xs text-muted-foreground">
            Cada arquivo traz uma linha de comentário{' '}
            <code className="rounded bg-muted px-1 py-0.5 text-[0.6875rem]">
              # obrigatorio: campo1,campo2
            </code>
            , o cabeçalho com os nomes exatos dos campos do banco e uma linha de exemplo. Abre
            direto no Excel (separador ponto e vírgula).
          </p>
          <ul role="list" className="grid gap-2 sm:grid-cols-2">
            {MODELOS_CSV.map((modelo) => (
              <li key={modelo.arquivo} className="rounded-lg border p-3">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{modelo.titulo}</p>
                    <p className="text-xs text-muted-foreground">
                      {modelo.arquivo} · coleção {modelo.colecao}
                    </p>
                    <p className="mt-1 text-xs text-muted-foreground">{modelo.descricao}</p>
                  </div>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => baixar(modelo)}
                    aria-label={`Baixar modelo ${modelo.arquivo}`}
                  >
                    <Download aria-hidden="true" className="mr-1.5 h-4 w-4" />
                    Baixar
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        </div>

        {/* ---------------- Importar de PDF ---------------- */}
        <div className="space-y-3 rounded-lg border p-4">
          <p className="text-sm font-medium">Importar dados de PDF de OS</p>
          <p className="text-xs text-muted-foreground">
            Carregue o PDF do relatório de serviço (ex.: “OS 3060 — Agro Evandro Bedin Sorriso MT”):
            o sistema lê no próprio navegador e mostra os campos identificados.
            <strong className="font-medium">
              {' '}
              Nada é gravado ainda — a importação efetiva para o banco vem em rodada futura.
            </strong>
          </p>
          <div className="flex flex-wrap items-center gap-2">
            <Input
              ref={pdfInputRef}
              id="pdf-os"
              type="file"
              accept="application/pdf,.pdf"
              className="hidden"
              onChange={(e) => void aoSelecionarPdf(e)}
            />
            <Button
              type="button"
              variant="outline"
              onClick={() => pdfInputRef.current?.click()}
              disabled={extraindo}
            >
              {extraindo ? (
                <Loader2 aria-hidden="true" className="mr-1.5 h-4 w-4 animate-spin" />
              ) : (
                <Upload aria-hidden="true" className="mr-1.5 h-4 w-4" />
              )}
              {extraindo ? 'Extraindo…' : 'Carregar PDF de OS'}
            </Button>
            {pdfNome && (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <FileText aria-hidden="true" className="h-3.5 w-3.5" />
                <span className="max-w-[24ch] truncate">{pdfNome}</span>
                <button
                  type="button"
                  className="rounded p-0.5 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  onClick={limpar}
                  aria-label="Descartar PDF carregado e campos extraídos"
                >
                  <Trash2 aria-hidden="true" className="h-3.5 w-3.5" />
                </button>
              </span>
            )}
          </div>

          <div aria-live="polite">
            <Label htmlFor="pdf-os" className="sr-only">
              Arquivo PDF da OS
            </Label>
            {erroPdf && (
              <Alert variant="destructive" role="alert">
                <AlertTitle>Não foi possível extrair</AlertTitle>
                <AlertDescription>{erroPdf}</AlertDescription>
              </Alert>
            )}
            {extraida && !erroPdf && (
              <div className="space-y-3">
                <Alert role="note">
                  <AlertTitle>Somente leitura</AlertTitle>
                  <AlertDescription>
                    Os campos abaixo vieram do PDF e podem ser conferidos/ajustados aqui. Nada é
                    gravado no banco nesta etapa.
                  </AlertDescription>
                </Alert>
                <dl className="grid gap-x-4 gap-y-3 sm:grid-cols-2">
                  {CAMPOS_OS.map((campo) => (
                    <div
                      key={campo.key}
                      className={campo.longo ? 'space-y-1.5 sm:col-span-2' : 'space-y-1.5'}
                    >
                      <dt>
                        <Label htmlFor={`os-${campo.key}`}>{campo.rotulo}</Label>
                      </dt>
                      <dd>
                        {campo.longo ? (
                          <Textarea
                            id={`os-${campo.key}`}
                            value={extraida[campo.key]}
                            onChange={(e) => atualizarCampo(campo.key, e.target.value)}
                            rows={6}
                            className="[field-sizing:content] max-h-60"
                          />
                        ) : (
                          <Input
                            id={`os-${campo.key}`}
                            value={extraida[campo.key]}
                            onChange={(e) => atualizarCampo(campo.key, e.target.value)}
                            autoComplete="off"
                          />
                        )}
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            )}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
