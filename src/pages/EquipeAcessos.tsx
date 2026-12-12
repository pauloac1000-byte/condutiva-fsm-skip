import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  KeyRound,
  Loader2,
  Mail,
  MailWarning,
  Plus,
  ShieldCheck,
  Trash2,
  UserRoundX,
  Users,
  X,
} from 'lucide-react'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/hooks/use-toast'
import { EquipeFormDialog } from '@/pages/EquipeAcessosForms'
import {
  apagarPessoa,
  aprovarPendente,
  desativarPessoa,
  listarEquipe,
  recusarPendente,
  reenviarLinkSenha,
  PERFIS_ACESSO,
  type EquipeCertificacao,
  type EquipeMembro,
} from '@/services/equipeAcessos'
import { cn } from '@/lib/utils'

const PERFIL_LABEL: Record<string, string> = Object.fromEntries(
  PERFIS_ACESSO.map((p) => [p.valor, p.rotulo]),
)

const SITUACAO_STYLE: Record<EquipeMembro['situacao'], string> = {
  Pendente: 'border-amber-500/40 bg-amber-500/10 text-amber-700',
  Ativo: 'border-[#B9D232]/40 bg-[#B9D232]/10 text-[#4D7C0F]',
  Inativo: 'border-border bg-muted text-muted-foreground',
}

/** NR com validade vencida (ou vencendo em até 30 dias) fica em destaque. */
function nrVencida(validade: string): boolean {
  if (!validade) return false
  const when = new Date(validade + 'T12:00:00')
  if (Number.isNaN(when.getTime())) return false
  return when.getTime() < Date.now()
}

function nrProxima(validade: string): boolean {
  if (!validade) return false
  const when = new Date(validade + 'T12:00:00')
  if (Number.isNaN(when.getTime())) return false
  const dias = (when.getTime() - Date.now()) / 86400000
  return dias >= 0 && dias <= 30
}

function validadeLabel(validade: string): string {
  if (!validade) return 'Sem validade'
  const when = new Date(validade + 'T12:00:00')
  if (Number.isNaN(when.getTime())) return validade
  return when.toLocaleDateString('pt-BR')
}

function normalizar(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
}

/** Toast do resultado de e-mail best-effort: sucesso honesto e falha explícita. */
function toastEmail(
  toast: ReturnType<typeof useToast>['toast'],
  resultado: { enviado: boolean; erro: string },
) {
  if (resultado.enviado) {
    toast({ title: 'E-mail enviado para a pessoa.' })
  } else {
    toast({
      title: 'A operação foi concluída, mas o e-mail NÃO partiu.',
      description: resultado.erro || 'Verifique a configuração do SMTP (mail-status no painel).',
      variant: 'destructive',
    })
  }
}

interface EquipePageProps {
  onDataChanged?: () => void
}

export default function EquipeAcessosPage({ onDataChanged }: EquipePageProps) {
  const { toast } = useToast()
  const [membros, setMembros] = useState<EquipeMembro[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<EquipeMembro | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)

  // Aprovar: pedido escolhido + perfil no ato (diálogo).
  const [aprovando, setAprovando] = useState<EquipeMembro | null>(null)
  const [perfilAprovacao, setPerfilAprovacao] = useState('')
  // Recusar: confirmação antes de remover o pedido.
  const [recusando, setRecusando] = useState<EquipeMembro | null>(null)
  // Apagar: confirmação (só é oferecido a quem não tem OS).
  const [apagando, setApagando] = useState<EquipeMembro | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const list = await listarEquipe()
      setMembros(list)
      setError(null)
    } catch {
      setError('Não foi possível carregar a equipe.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const filtered = useMemo(() => {
    const term = normalizar(search)
    if (!term) return membros
    return membros.filter((membro) =>
      [membro.nome, membro.email, membro.cidadeBase, PERFIL_LABEL[membro.perfil] ?? membro.perfil]
        .join(' ')
        .toLowerCase()
        .includes(term),
    )
  }, [membros, search])

  const pendentes = useMemo(() => membros.filter((m) => m.situacao === 'Pendente'), [membros])

  const contagem = useMemo(
    () => ({
      total: membros.length,
      ativos: membros.filter((m) => m.situacao === 'Ativo').length,
      pendentes: pendentes.length,
    }),
    [membros, pendentes],
  )

  function handleSaved() {
    loadData()
    onDataChanged?.()
  }

  function handleEdit(membro: EquipeMembro) {
    setEditing(membro)
    setDialogOpen(true)
  }

  function handleNew() {
    setEditing(null)
    setDialogOpen(true)
  }

  async function run(membro: EquipeMembro, action: () => Promise<void>) {
    setSavingId(membro.id)
    try {
      await action()
      await loadData()
      onDataChanged?.()
    } catch (error) {
      toast({
        title: error instanceof Error ? error.message : 'Não foi possível concluir a operação.',
        variant: 'destructive',
      })
    } finally {
      setSavingId(null)
    }
  }

  const handleDesativar = (membro: EquipeMembro) =>
    run(membro, async () => {
      const email = await desativarPessoa(membro.id, membro.situacao === 'Inativo')
      toastEmail(toast, email)
      toast({
        title:
          membro.situacao === 'Inativo'
            ? `${membro.nome} reativado.`
            : `${membro.nome} desativado.`,
      })
    })

  const handleApagar = (membro: EquipeMembro) =>
    run(membro, async () => {
      await apagarPessoa(membro.id)
      setApagando(null)
      toast({ title: `${membro.nome} apagado.` })
    })

  const handleReenviarSenha = (membro: EquipeMembro) =>
    run(membro, async () => {
      const email = await reenviarLinkSenha(membro.id)
      toastEmail(toast, email)
    })

  function abrirAprovacao(membro: EquipeMembro) {
    setAprovando(membro)
    setPerfilAprovacao(membro.perfil && PERFIL_LABEL[membro.perfil] ? membro.perfil : '')
  }

  const handleAprovar = () =>
    run(aprovando!, async () => {
      const email = await aprovarPendente(
        aprovando!.id,
        perfilAprovacao as Parameters<typeof aprovarPendente>[1],
      )
      setAprovando(null)
      toast({
        title: `${aprovando!.nome} agora é ${PERFIL_LABEL[perfilAprovacao] ?? perfilAprovacao} — acesso ativo.`,
      })
      toastEmail(toast, email)
    })

  const handleRecusar = () =>
    run(recusando!, async () => {
      const email = await recusarPendente(recusando!.id)
      setRecusando(null)
      toast({ title: `Pedido de ${recusando!.nome} recusado.` })
      toastEmail(toast, email)
    })

  return (
    <div className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 md:px-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-1">
          <Button asChild variant="ghost" size="sm" className="-ml-2 text-muted-foreground">
            <Link to="/">
              <ArrowLeft className="size-4" aria-hidden="true" />
              Voltar ao painel
            </Link>
          </Button>
          <h1 className="text-2xl font-semibold tracking-tight text-foreground md:text-3xl">
            Equipe e Acessos
          </h1>
          <p className="text-sm text-muted-foreground">
            Cadastro unificado de pessoa e usuário: quem faz parte da equipe e como cada um acessa o
            sistema.
          </p>
        </div>
        <Button onClick={handleNew}>
          <Plus className="size-4" aria-hidden="true" />
          Nova pessoa
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        <Badge variant="outline" className="gap-1.5">
          <Users className="size-3.5" aria-hidden="true" />
          {contagem.total} pessoas
        </Badge>
        <Badge variant="outline" className="border-[#B9D232]/40 text-[#4D7C0F]">
          {contagem.ativos} ativos
        </Badge>
        {contagem.pendentes > 0 && (
          <Badge variant="outline" className="border-amber-500/40 text-amber-700">
            {contagem.pendentes} pendentes
          </Badge>
        )}
      </div>

      <Tabs defaultValue="equipe">
        <TabsList>
          <TabsTrigger value="equipe">Equipe</TabsTrigger>
          <TabsTrigger value="pendentes">
            Pendentes
            {contagem.pendentes > 0 && (
              <Badge
                variant="outline"
                className="ml-2 border-amber-500/40 px-1.5 text-xs text-amber-700"
              >
                {contagem.pendentes}
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>

        <TabsContent value="equipe" className="mt-4 space-y-4">
          <div className="max-w-md">
            <label htmlFor="equipe-search" className="sr-only">
              Buscar pessoa por nome, e-mail, perfil ou cidade-base
            </label>
            <Input
              id="equipe-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, e-mail, perfil ou cidade…"
              type="search"
            />
          </div>

          {error && (
            <div
              className="flex flex-wrap items-center gap-3 rounded-md bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
              role="alert"
            >
              <span>Erro ao carregar a equipe. Verifique a conexão e tente novamente.</span>
              <Button size="sm" variant="outline" onClick={loadData}>
                Tentar novamente
              </Button>
            </div>
          )}

          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 4 }).map((_, index) => (
                <Card key={index}>
                  <CardHeader className="pb-3">
                    <Skeleton className="h-5 w-2/3" />
                    <Skeleton className="h-4 w-1/3" />
                  </CardHeader>
                  <CardContent className="space-y-2">
                    <Skeleton className="h-4 w-full" />
                    <Skeleton className="h-4 w-3/5" />
                  </CardContent>
                </Card>
              ))}
            </div>
          ) : !error && filtered.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
                <Users className="size-10 text-muted-foreground" aria-hidden="true" />
                <p className="font-medium text-foreground">
                  {search
                    ? 'Nenhuma pessoa encontrada para a busca.'
                    : 'Nenhuma pessoa cadastrada.'}
                </p>
                {!search && (
                  <Button onClick={handleNew}>
                    <Plus className="size-4" aria-hidden="true" />
                    Nova pessoa
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {filtered.map((membro) => (
                <Card key={membro.id}>
                  <CardContent className="flex flex-col gap-4 p-4 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-base leading-snug">{membro.nome}</CardTitle>
                        <Badge
                          variant="outline"
                          className={cn('shrink-0', SITUACAO_STYLE[membro.situacao])}
                        >
                          {membro.situacao}
                        </Badge>
                      </div>
                      <p className="flex items-center gap-1.5 truncate text-sm text-muted-foreground">
                        <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{membro.email || '—'}</span>
                      </p>
                      <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                        <div className="flex gap-1.5">
                          <dt className="text-muted-foreground">Perfil:</dt>
                          <dd className="font-medium text-foreground">
                            {PERFIL_LABEL[membro.perfil] ?? (membro.perfil || '—')}
                          </dd>
                        </div>
                        <div className="flex gap-1.5">
                          <dt className="text-muted-foreground">Tipo:</dt>
                          <dd className="font-medium text-foreground">{membro.tipo}</dd>
                        </div>
                        <div className="flex gap-1.5">
                          <dt className="text-muted-foreground">Cidade-base:</dt>
                          <dd className="font-medium text-foreground">
                            {membro.cidadeBase || '—'}
                          </dd>
                        </div>
                      </dl>
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          NRs / certificações
                        </p>
                        {membro.nrs.length === 0 ? (
                          <p className="text-sm text-muted-foreground">Nenhuma NR registrada.</p>
                        ) : (
                          <ul className="flex flex-wrap gap-1.5">
                            {membro.nrs.map((cert, index) => (
                              <li key={`${cert.nr}-${index}`}>
                                <Badge
                                  variant="outline"
                                  className={cn(
                                    'gap-1 font-normal',
                                    nrVencida(cert.validade) &&
                                      'border-destructive/40 bg-destructive/10 text-destructive',
                                    nrProxima(cert.validade) &&
                                      !nrVencida(cert.validade) &&
                                      'border-amber-500/40 bg-amber-500/10 text-amber-700',
                                  )}
                                >
                                  <ShieldCheck className="size-3" aria-hidden="true" />
                                  {cert.nr} · {validadeLabel(cert.validade)}
                                </Badge>
                              </li>
                            ))}
                          </ul>
                        )}
                      </div>
                    </div>
                    <div className="flex shrink-0 flex-row flex-wrap gap-2 md:flex-col md:items-end">
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleEdit(membro)}
                        disabled={savingId === membro.id}
                      >
                        Editar
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleReenviarSenha(membro)}
                        disabled={savingId === membro.id || !membro.email}
                      >
                        {savingId === membro.id ? (
                          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                        ) : (
                          <KeyRound className="size-4" aria-hidden="true" />
                        )}
                        Reenviar link de senha
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleDesativar(membro)}
                        disabled={savingId === membro.id}
                      >
                        <UserRoundX className="size-4" aria-hidden="true" />
                        {membro.situacao === 'Inativo' ? 'Reativar' : 'Desativar'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setApagando(membro)}
                        disabled={savingId === membro.id || membro.possuiOs}
                        aria-label={
                          membro.possuiOs
                            ? `${membro.nome} tem OS vinculada — só pode ser desativado`
                            : `Apagar ${membro.nome}`
                        }
                        title={
                          membro.possuiOs
                            ? 'Tem OS vinculada: use Desativar.'
                            : 'Apaga pessoa e acesso (sem volta).'
                        }
                      >
                        <Trash2 className="size-4" aria-hidden="true" />
                        Apagar
                      </Button>
                    </div>
                  </CardContent>
                </Card>
              ))}
            </div>
          )}
        </TabsContent>

        <TabsContent value="pendentes" className="mt-4 space-y-3">
          {!loading && !error && pendentes.length === 0 ? (
            <Card>
              <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
                <ShieldCheck className="size-10 text-muted-foreground" aria-hidden="true" />
                <p className="font-medium text-foreground">Nenhum pedido de acesso pendente.</p>
                <p className="text-sm text-muted-foreground">
                  Pedidos feitos pelo link "Solicitar acesso" na tela de login aparecem aqui.
                </p>
              </CardContent>
            </Card>
          ) : (
            pendentes.map((membro) => (
              <Card key={membro.id}>
                <CardContent className="flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-base leading-snug">{membro.nome}</CardTitle>
                      <Badge variant="outline" className={cn(SITUACAO_STYLE[membro.situacao])}>
                        Pendente
                      </Badge>
                    </div>
                    <p className="flex items-center gap-1.5 truncate text-sm text-muted-foreground">
                      <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{membro.email || '—'}</span>
                    </p>
                    {membro.cidadeBase && (
                      <p className="text-sm text-muted-foreground">
                        Cidade-base: {membro.cidadeBase}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button
                      size="sm"
                      onClick={() => abrirAprovacao(membro)}
                      disabled={savingId === membro.id}
                    >
                      <Check className="size-4" aria-hidden="true" />
                      Aprovar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setRecusando(membro)}
                      disabled={savingId === membro.id}
                    >
                      <X className="size-4" aria-hidden="true" />
                      Recusar
                    </Button>
                  </div>
                </CardContent>
              </Card>
            ))
          )}
          {loading && (
            <Card>
              <CardContent className="flex items-center gap-3 py-8 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                Carregando pedidos…
              </CardContent>
            </Card>
          )}
        </TabsContent>
      </Tabs>

      {/* Aprovar: escolhe o perfil no ato. */}
      <Dialog
        open={Boolean(aprovando)}
        onOpenChange={(open) => {
          if (!open) setAprovando(null)
        }}
      >
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Aprovar acesso de {aprovando?.nome ?? ''}</DialogTitle>
            <DialogDescription>
              Escolha o perfil que a pessoa passa a ter. Um e-mail com o link para definir a senha é
              enviado a ela em seguida.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-1.5">
            <Label htmlFor="aprovacao-perfil">Perfil *</Label>
            <Select value={perfilAprovacao} onValueChange={setPerfilAprovacao}>
              <SelectTrigger id="aprovacao-perfil">
                <SelectValue placeholder="Selecione…" />
              </SelectTrigger>
              <SelectContent>
                {PERFIS_ACESSO.map((option) => (
                  <SelectItem key={option.valor} value={option.valor}>
                    {option.rotulo}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setAprovando(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleAprovar}
              disabled={!perfilAprovacao || savingId === aprovando?.id}
            >
              {savingId === aprovando?.id && (
                <Loader2 className="size-4 animate-spin" aria-hidden="true" />
              )}
              Aprovar
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Recusar: confirmação antes de remover o pedido. */}
      <AlertDialog
        open={Boolean(recusando)}
        onOpenChange={(open) => {
          if (!open) setRecusando(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Recusar o pedido de {recusando?.nome ?? ''}?</AlertDialogTitle>
            <AlertDialogDescription>
              O acesso pendente é removido e a pessoa recebe um e-mail avisando da recusa. Ela pode
              solicitar acesso novamente depois.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault()
                handleRecusar()
              }}
            >
              Recusar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Apagar: confirmação; o servidor recusa quando há OS vinculada. */}
      <AlertDialog
        open={Boolean(apagando)}
        onOpenChange={(open) => {
          if (!open) setApagando(null)
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Apagar {apagando?.nome ?? ''}?</AlertDialogTitle>
            <AlertDialogDescription>
              Apaga o cadastro e o acesso desta pessoa, sem volta. Só é possível para quem não tem
              ordem de serviço vinculada — com OS, use Desativar.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(event) => {
                event.preventDefault()
                if (apagando) handleApagar(apagando)
              }}
            >
              Apagar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <EquipeFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
        onSaved={handleSaved}
      />
    </div>
  )
}

export type { EquipeCertificacao }
