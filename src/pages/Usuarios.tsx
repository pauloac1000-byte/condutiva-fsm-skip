import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowLeft,
  Check,
  KeyRound,
  Loader2,
  Mail,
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
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useToast } from '@/hooks/use-toast'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import type { PerfilAcesso } from '@/services/usuarios'
import { UsuarioFormDialog } from '@/pages/UsuarioFormDialog'
import {
  alternarAtivoUsuario,
  apagarUsuario,
  aprovarPendente,
  listarUsuarios,
  recusarPendente,
  PERFIS_ACESSO,
  type UsuarioItem,
} from '@/services/usuarios'
import { cn } from '@/lib/utils'

const PAPEL_LABEL: Record<string, string> = Object.fromEntries(
  PERFIS_ACESSO.map((p) => [p.valor, p.rotulo]),
)

const SITUACAO_STYLE: Record<UsuarioItem['situacao'], string> = {
  Pendente: 'border-amber-500/40 bg-amber-500/10 text-amber-700',
  Ativo: 'border-[#B9D232]/40 bg-[#B9D232]/10 text-[#4D7C0F]',
  Desativado: 'border-destructive/40 bg-destructive/10 text-destructive',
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

interface UsuariosPageProps {
  onDataChanged?: () => void
}

export default function UsuariosPage({ onDataChanged }: UsuariosPageProps) {
  const { toast } = useToast()
  const [usuarios, setUsuarios] = useState<UsuarioItem[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<UsuarioItem | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)
  // Aprovar: pedido pendente + papel no ato (diálogo próprio).
  const [aprovando, setAprovando] = useState<UsuarioItem | null>(null)
  const [papelAprovacao, setPapelAprovacao] = useState('')
  const [senhaAprovacao, setSenhaAprovacao] = useState('')
  // Recusar: confirmação antes de remover o pedido.
  const [recusando, setRecusando] = useState<UsuarioItem | null>(null)
  // Apagar: confirmação (só é oferecido a quem não tem OS).
  const [apagando, setApagando] = useState<UsuarioItem | null>(null)

  const loadData = useCallback(async () => {
    setLoading(true)
    try {
      const list = await listarUsuarios()
      setUsuarios(list)
      setError(null)
    } catch {
      setError('Não foi possível carregar os usuários.')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    loadData()
  }, [loadData])

  const filtered = useMemo(() => {
    const term = normalizar(search)
    if (!term) return usuarios
    return usuarios.filter((usuario) =>
      [usuario.nome, usuario.email, usuario.cidadeBase, PAPEL_LABEL[usuario.papel] ?? usuario.papel]
        .join(' ')
        .toLowerCase()
        .includes(term),
    )
  }, [usuarios, search])

  const pendentes = useMemo(() => usuarios.filter((u) => u.situacao === 'Pendente'), [usuarios])

  const contagem = useMemo(
    () => ({
      total: usuarios.length,
      ativos: usuarios.filter((u) => u.situacao === 'Ativo').length,
      pendentes: pendentes.length,
      desativados: usuarios.filter((u) => u.situacao === 'Desativado').length,
    }),
    [usuarios, pendentes],
  )

  function handleSaved() {
    loadData()
    onDataChanged?.()
  }

  function handleEdit(usuario: UsuarioItem) {
    setEditing(usuario)
    setDialogOpen(true)
  }

  function handleNew() {
    setEditing(null)
    setDialogOpen(true)
  }

  async function run(usuario: UsuarioItem, action: () => Promise<void>) {
    setSavingId(usuario.id)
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

  const handleAlternar = (usuario: UsuarioItem) =>
    run(usuario, async () => {
      await alternarAtivoUsuario(usuario.id, usuario.situacao !== 'Desativado')
      toast({
        title:
          usuario.situacao === 'Desativado'
            ? `${usuario.nome} reativado — já pode entrar com a senha dele.`
            : `${usuario.nome} desativado — o acesso dele está bloqueado.`,
      })
    })

  const handleApagar = (usuario: UsuarioItem) =>
    run(usuario, async () => {
      await apagarUsuario(usuario.id)
      setApagando(null)
      toast({ title: `${usuario.nome} apagado.` })
    })

  const handleAprovar = async () => {
    if (!aprovando || !papelAprovacao || savingId) return
    await run(aprovando, async () => {
      await aprovarPendente(aprovando.id, papelAprovacao as PerfilAcesso, senhaAprovacao)
      setAprovando(null)
      setSenhaAprovacao('')
      toast({
        title: `${aprovando.nome} aprovado como ${
          PAPEL_LABEL[papelAprovacao] ?? papelAprovacao
        } — acesso ativo, sem e-mail.`,
      })
    })
  }

  const handleRecusar = async () => {
    if (!recusando || savingId) return
    await run(recusando, async () => {
      await recusarPendente(recusando.id)
      setRecusando(null)
      toast({ title: `Pedido de ${recusando.nome} recusado.` })
    })
  }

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
            Usuários
          </h1>
          <p className="text-sm text-muted-foreground">
            Quem faz parte da equipe e como cada um acessa o sistema. Nada é enviado por e-mail: a
            senha de cada usuário é definida aqui, por você.
          </p>
        </div>
        <Button onClick={handleNew}>
          <Plus className="size-4" aria-hidden="true" />
          Novo usuário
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
        {contagem.desativados > 0 && (
          <Badge variant="outline" className="border-destructive/40 text-destructive">
            {contagem.desativados} desativados
          </Badge>
        )}
        {contagem.pendentes > 0 && (
          <Badge variant="outline" className="border-amber-500/40 text-amber-700">
            {contagem.pendentes} pendentes
          </Badge>
        )}
      </div>

      <Tabs defaultValue="usuarios">
        <TabsList>
          <TabsTrigger value="usuarios">Usuários</TabsTrigger>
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

        <TabsContent value="usuarios" className="mt-4 space-y-4">
          <div className="max-w-md">
            <label htmlFor="usuarios-search" className="sr-only">
              Buscar usuário por nome, e-mail, papel ou cidade-base
            </label>
            <Input
              id="usuarios-search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Buscar por nome, e-mail, papel ou cidade…"
              type="search"
            />
          </div>

          {error && (
            <div
              className="flex flex-wrap items-center gap-3 rounded-md bg-destructive/10 px-3 py-2 text-sm font-medium text-destructive"
              role="alert"
            >
              <span>Erro ao carregar os usuários. Verifique a conexão e tente novamente.</span>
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
                    ? 'Nenhum usuário encontrado para a busca.'
                    : 'Nenhum usuário cadastrado.'}
                </p>
                {!search && (
                  <Button onClick={handleNew}>
                    <Plus className="size-4" aria-hidden="true" />
                    Novo usuário
                  </Button>
                )}
              </CardContent>
            </Card>
          ) : (
            <div className="space-y-3">
              {filtered.map((usuario) => (
                <Card key={usuario.id}>
                  <CardContent className="flex flex-col gap-4 p-4 md:flex-row md:items-start md:justify-between">
                    <div className="min-w-0 flex-1 space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <CardTitle className="text-base leading-snug">{usuario.nome}</CardTitle>
                        <Badge
                          variant="outline"
                          className={cn('shrink-0', SITUACAO_STYLE[usuario.situacao])}
                        >
                          {usuario.situacao}
                        </Badge>
                      </div>
                      <p className="flex items-center gap-1.5 truncate text-sm text-muted-foreground">
                        <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{usuario.email || '—'}</span>
                      </p>
                      <dl className="flex flex-wrap gap-x-5 gap-y-1 text-sm">
                        <div className="flex gap-1.5">
                          <dt className="text-muted-foreground">Papel:</dt>
                          <dd className="font-medium text-foreground">
                            {PAPEL_LABEL[usuario.papel] ?? (usuario.papel || '—')}
                          </dd>
                        </div>
                        <div className="flex gap-1.5">
                          <dt className="text-muted-foreground">Tipo:</dt>
                          <dd className="font-medium text-foreground">{usuario.tipo}</dd>
                        </div>
                        <div className="flex gap-1.5">
                          <dt className="text-muted-foreground">Cidade-base:</dt>
                          <dd className="font-medium text-foreground">
                            {usuario.cidadeBase || '—'}
                          </dd>
                        </div>
                      </dl>
                      <div className="space-y-1.5">
                        <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          NRs / certificações
                        </p>
                        {usuario.certificacoes.length === 0 ? (
                          <p className="text-sm text-muted-foreground">Nenhuma NR registrada.</p>
                        ) : (
                          <ul className="flex flex-wrap gap-1.5">
                            {usuario.certificacoes.map((cert, index) => (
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
                        onClick={() => handleEdit(usuario)}
                        disabled={savingId === usuario.id}
                      >
                        Editar
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        onClick={() => handleAlternar(usuario)}
                        disabled={savingId === usuario.id || usuario.situacao === 'Pendente'}
                      >
                        <UserRoundX className="size-4" aria-hidden="true" />
                        {usuario.situacao === 'Desativado' || usuario.situacao === 'Inativo'
                          ? 'Reativar'
                          : 'Desativar'}
                      </Button>
                      <Button
                        size="sm"
                        variant="ghost"
                        className="text-destructive hover:text-destructive"
                        onClick={() => setApagando(usuario)}
                        disabled={savingId === usuario.id || usuario.possuiOs}
                        aria-label={
                          usuario.possuiOs
                            ? `${usuario.nome} tem OS vinculada — só pode ser desativado`
                            : `Apagar ${usuario.nome}`
                        }
                        title={
                          usuario.possuiOs
                            ? 'Tem OS vinculada: use Desativar.'
                            : 'Apaga o cadastro e o acesso (sem volta).'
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
                  Pedidos feitos pelo link "Solicitar acesso" na tela de login aparecem aqui. A
                  aprovação define o papel e a senha direto aqui, sem e-mail.
                </p>
              </CardContent>
            </Card>
          ) : (
            pendentes.map((usuario) => (
              <Card key={usuario.id}>
                <CardContent className="flex flex-col gap-4 p-4 md:flex-row md:items-center md:justify-between">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle className="text-base leading-snug">{usuario.nome}</CardTitle>
                      <Badge variant="outline" className={cn(SITUACAO_STYLE[usuario.situacao])}>
                        Pendente
                      </Badge>
                    </div>
                    <p className="flex items-center gap-1.5 truncate text-sm text-muted-foreground">
                      <Mail className="size-3.5 shrink-0" aria-hidden="true" />
                      <span className="truncate">{usuario.email || '—'}</span>
                    </p>
                  </div>
                  <div className="flex shrink-0 gap-2">
                    <Button
                      size="sm"
                      onClick={() => {
                        setAprovando(usuario)
                        setPapelAprovacao(
                          usuario.papel && PAPEL_LABEL[usuario.papel] ? usuario.papel : '',
                        )
                        setSenhaAprovacao('')
                      }}
                      disabled={savingId === usuario.id}
                    >
                      <Check className="size-4" aria-hidden="true" />
                      Aprovar
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="text-destructive hover:text-destructive"
                      onClick={() => setRecusando(usuario)}
                      disabled={savingId === usuario.id}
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

      {/* Aprovar pedido pendente: papel + senha definidos na tela, sem e-mail. */}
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
              Escolha o papel e defina a senha de acesso (mínimo 8 caracteres). Nenhum e-mail é
              enviado: passe a senha ao usuário por outro meio.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="aprovacao-papel">Papel *</Label>
              <Select value={papelAprovacao} onValueChange={setPapelAprovacao}>
                <SelectTrigger id="aprovacao-papel">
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
            <div className="space-y-1.5">
              <Label htmlFor="aprovacao-senha">Senha *</Label>
              <Input
                id="aprovacao-senha"
                type="password"
                value={senhaAprovacao}
                onChange={(e) => setSenhaAprovacao(e.target.value)}
                autoComplete="new-password"
                minLength={8}
              />
              {senhaAprovacao.length > 0 && senhaAprovacao.length < 8 && (
                <p className="text-sm text-destructive" role="alert">
                  A senha precisa ter pelo menos 8 caracteres.
                </p>
              )}
            </div>
          </div>
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => setAprovando(null)}>
              Cancelar
            </Button>
            <Button
              type="button"
              onClick={handleAprovar}
              disabled={!papelAprovacao || senhaAprovacao.length < 8 || savingId === aprovando?.id}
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
              O acesso pendente é removido e a pessoa não conseguirá entrar no sistema. Ela pode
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

      <UsuarioFormDialog
        open={dialogOpen}
        onOpenChange={setDialogOpen}
        editing={editing}
        onSaved={handleSaved}
      />
    </div>
  )
}
