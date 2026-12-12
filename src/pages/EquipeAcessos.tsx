import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Mail, Plus, ShieldCheck, Users } from 'lucide-react'

import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { EquipeFormDialog } from '@/pages/EquipeAcessosForms'
import {
  atualizarPessoa,
  listarEquipe,
  type EquipeCertificacao,
  type EquipeMembro,
} from '@/services/equipeAcessos'
import { cn } from '@/lib/utils'

const PERFIL_LABEL: Record<string, string> = {
  gestor: 'Gestor',
  lider: 'Líder Técnico',
  comercial: 'Comercial',
  tecnico: 'Técnico',
  parceiro: 'Parceiro',
}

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

interface EquipePageProps {
  onDataChanged?: () => void
}

export default function EquipeAcessosPage({ onDataChanged }: EquipePageProps) {
  const [membros, setMembros] = useState<EquipeMembro[]>([])
  const [loading, setLoading] = useState(true)
  const [search, setSearch] = useState('')
  const [dialogOpen, setDialogOpen] = useState(false)
  const [editing, setEditing] = useState<EquipeMembro | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [savingId, setSavingId] = useState<string | null>(null)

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
    const term = search
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
    if (!term) return membros
    return membros.filter((membro) =>
      [membro.nome, membro.email, membro.cidadeBase, PERFIL_LABEL[membro.perfil] ?? membro.perfil]
        .join(' ')
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .includes(term),
    )
  }, [membros, search])

  function handleSaved() {
    setLoading(true)
    loadData()
    onDataChanged?.()
  }

  async function handleSituacao(membro: EquipeMembro, ativo: boolean) {
    setSavingId(membro.id)
    try {
      await atualizarPessoa(membro.id, { ativo })
      await loadData()
      onDataChanged?.()
    } catch {
      // Falha silenciosa: a lista recarrega com a situação anterior.
    } finally {
      setSavingId(null)
    }
  }

  function handleEdit(membro: EquipeMembro) {
    setEditing(membro)
    setDialogOpen(true)
  }

  function handleNew() {
    setEditing(null)
    setDialogOpen(true)
  }

  const contagem = useMemo(() => {
    return {
      total: membros.length,
      ativos: membros.filter((m) => m.situacao === 'Ativo').length,
      pendentes: membros.filter((m) => m.situacao === 'Pendente').length,
    }
  }, [membros])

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
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setLoading(true)
              loadData()
            }}
          >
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
              {search ? 'Nenhuma pessoa encontrada para a busca.' : 'Nenhuma pessoa cadastrada.'}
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
                      <dd className="font-medium text-foreground">{membro.cidadeBase || '—'}</dd>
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
                <div className="flex shrink-0 flex-row gap-2 md:flex-col">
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
                    variant="ghost"
                    onClick={() => handleSituacao(membro, membro.situacao !== 'Inativo')}
                    disabled={savingId === membro.id}
                  >
                    {membro.situacao === 'Inativo' ? 'Reativar' : 'Inativar'}
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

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
