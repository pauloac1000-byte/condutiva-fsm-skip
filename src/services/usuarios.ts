/**
 * Usuários — cadastro e gestão de acesso direto na tela (só Gestor).
 *
 * A lista vem do hook de servidor GET /backend/v1/condutiva/equipe/acessos,
 * que junta pessoas + user_profiles + users. TODA escrita (criar, editar,
 * desativar/reativar, apagar) passa por hook com o papel de Gestor resolvido
 * NO SERVIDOR — as regras de API de users/user_profiles continuam fechadas.
 *
 * SEM E-MAIL em nenhuma operação: a senha é definida pelo Gestor na tela
 * (nunca exibida depois de salva) e a desativação bloqueia o login no
 * servidor (user_profiles.status = "desativada").
 */
import pb from '@/lib/pocketbase/client'
import { toRemoteError } from '@/services/remoteStore'

export interface UsuarioCertificacao {
  nr: string
  validade: string
}

export type UsuarioSituacao = 'Pendente' | 'Ativo' | 'Desativado' | 'Inativo'

export interface UsuarioItem {
  /** id do cadastro unificado (coleção pessoas). */
  id: string
  nome: string
  email: string
  perfil: string
  tipo: 'Interno' | 'Parceiro'
  cidadeBase: string
  telefone: string
  /** NRs com validade, do campo certificacoes da pessoa. */
  nrs: UsuarioCertificacao[]
  /** Situação do acesso derivada no cliente a partir do status do perfil. */
  situacao: UsuarioSituacao
  /** Status bruto do acesso: 'pendente' | 'ativa' | 'desativada' | '' (sem acesso). */
  statusAcesso: 'pendente' | 'ativa' | 'desativada' | ''
  /** Verdadeiro quando o servidor achou OS vinculada a esta pessoa. */
  possuiOs: boolean
  /** Verdadeiro quando existe login (user) pendente ou ativo. */
  temAcesso: boolean
}

export const PERFIS_ACESSO = [
  { valor: 'gestor', rotulo: 'Gestor' },
  { valor: 'lider', rotulo: 'Líder Técnico' },
  { valor: 'comercial', rotulo: 'Comercial' },
  { valor: 'tecnico', rotulo: 'Técnico' },
  { valor: 'parceiro', rotulo: 'Parceiro' },
] as const

export type PerfilAcesso = (typeof PERFIS_ACESSO)[number]['valor']

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

interface MembroHook {
  id?: string
  nome?: string
  email?: string
  tipo?: string
  cidadeBase?: string
  telefone?: string
  ativo?: boolean
  perfilLogin?: string
  status?: string
  temAcesso?: boolean
  possuiOs?: boolean
  certificacoes?: Array<{ tipo?: string; validade?: string }>
}

interface AcessosResponse {
  membros?: MembroHook[]
}

function mapUsuario(m: MembroHook): UsuarioItem {
  const ativo = m.ativo !== false
  const status =
    m.status === 'pendente'
      ? 'pendente'
      : m.status === 'ativa'
        ? 'ativa'
        : m.status === 'desativada'
          ? 'desativada'
          : ''
  // Desativado: perfil marcado "desativada" OU pessoa inativa no cadastro.
  // Pendente: pedido aguardando aprovação. Ativo: acesso liberado.
  const situacao: UsuarioSituacao =
    status === 'desativada' || !ativo
      ? 'Desativado'
      : status === 'pendente'
        ? 'Pendente'
        : status === 'ativa'
          ? 'Ativo'
          : 'Inativo'
  return {
    id: str(m.id),
    nome: str(m.nome),
    email: str(m.email),
    perfil: str(m.perfilLogin),
    tipo: str(m.tipo) === 'Parceiro' ? 'Parceiro' : 'Interno',
    cidadeBase: str(m.cidadeBase),
    telefone: str(m.telefone),
    nrs: (Array.isArray(m.certificacoes) ? m.certificacoes : [])
      .map((cert) => ({ nr: str(cert?.tipo), validade: str(cert?.validade) }))
      .filter((cert) => cert.nr),
    situacao,
    statusAcesso: status,
    possuiOs: m.possuiOs === true,
    temAcesso: m.temAcesso === true,
  }
}

/** Lista os usuários com a situação do acesso, resolvida NO SERVIDOR. */
export async function listarUsuarios(): Promise<UsuarioItem[]> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/equipe/acessos', {
      method: 'GET',
      body: {},
    })) as AcessosResponse
    return (Array.isArray(res?.membros) ? res.membros : []).map(mapUsuario).filter((m) => m.id)
  } catch (error) {
    throw toRemoteError(error, 'Falha ao carregar os usuários.')
  }
}

export interface UsuarioInput {
  nome: string
  email: string
  perfil: string
  senha: string
  tipo: 'Interno' | 'Parceiro'
  cidadeBase?: string
  telefone?: string
  nrs?: UsuarioCertificacao[]
}

/** Cria pessoa + usuário + perfil com a senha definida na tela (sem e-mail). */
export async function criarUsuario(input: UsuarioInput): Promise<void> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/equipe/criar', {
      method: 'POST',
      body: {
        nome: input.nome.trim(),
        email: input.email.trim().toLowerCase(),
        perfil: input.perfil,
        senha: input.senha,
        tipo: input.tipo,
        cidadeBase: (input.cidadeBase ?? '').trim(),
        telefone: (input.telefone ?? '').trim(),
        nrs: (input.nrs ?? []).filter((cert) => cert.nr.trim()),
      },
    })) as { ok?: boolean; error?: string }
    if (!res?.ok) throw new Error(res?.error || 'Não foi possível criar o usuário.')
  } catch (error) {
    throw new Error(extrairErro(error, 'Não foi possível criar o usuário.'))
  }
}

export interface UsuarioPatch {
  nome?: string
  email?: string
  perfil?: string
  /** Opcional na edição: em branco mantém a senha atual. Nunca é exibida. */
  senha?: string
  tipo?: 'Interno' | 'Parceiro'
  cidadeBase?: string
  telefone?: string
  nrs?: UsuarioCertificacao[]
}

/** Altera nome/e-mail/papel/senha do usuário direto na tela (sem e-mail). */
export async function atualizarUsuario(pessoaId: string, patch: UsuarioPatch): Promise<void> {
  const body: Record<string, unknown> = { pessoaId }
  if (patch.nome !== undefined) body.nome = patch.nome.trim()
  if (patch.email !== undefined) body.email = patch.email.trim().toLowerCase()
  if (patch.perfil !== undefined) body.perfil = patch.perfil
  if (patch.senha) body.senha = patch.senha
  if (patch.tipo !== undefined) body.tipo = patch.tipo
  if (patch.cidadeBase !== undefined) body.cidadeBase = patch.cidadeBase.trim()
  if (patch.telefone !== undefined) body.telefone = patch.telefone.trim()
  if (patch.nrs !== undefined) body.nrs = patch.nrs.filter((cert) => cert.nr.trim())
  try {
    const res = (await pb.send('/backend/v1/condutiva/equipe/usuario', {
      method: 'POST',
      body,
    })) as { ok?: boolean; error?: string }
    if (!res?.ok) throw new Error(res?.error || 'Não foi possível salvar o usuário.')
  } catch (error) {
    throw new Error(extrairErro(error, 'Não foi possível salvar o usuário.'))
  }
}

/**
 * Desativa (ou reativa) o acesso: pessoas.ativo=false e, quando há login,
 * user_profiles.status = "desativada" — o servidor bloqueia o login.
 */
export async function alternarAtivoUsuario(pessoaId: string, reativar = false): Promise<void> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/equipe/desativar', {
      method: 'POST',
      body: { pessoaId, reativar },
    })) as { ok?: boolean; error?: string }
    if (!res?.ok) throw new Error(res?.error || 'Não foi possível alterar o acesso.')
  } catch (error) {
    throw new Error(extrairErro(error, 'Não foi possível alterar o acesso.'))
  }
}

/**
 * Apaga o usuário — o SERVIDOR recusa (409) quando ele tem OS vinculada,
 * sugerindo Desativar.
 */
export async function apagarUsuario(pessoaId: string): Promise<void> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/equipe/apagar', {
      method: 'POST',
      body: { pessoaId },
    })) as { ok?: boolean; error?: string }
    if (!res?.ok) throw new Error(res?.error || 'Não foi possível apagar.')
  } catch (error) {
    throw new Error(extrairErro(error, 'Não foi possível apagar.'))
  }
}

/**
 * Aprova o pedido pendente escolhendo perfil e definindo a senha na tela
 * (sem e-mail).
 */
export async function aprovarPendente(pessoaId: string, perfil: PerfilAcesso, senha: string) {
  try {
    const res = (await pb.send('/backend/v1/condutiva/equipe/aprovar', {
      method: 'POST',
      body: { pessoaId, perfil, senha },
    })) as { ok?: boolean; error?: string }
    if (!res?.ok) throw new Error(res?.error || 'Não foi possível aprovar o pedido.')
  } catch (error) {
    throw new Error(extrairErro(error, 'Não foi possível aprovar o pedido.'))
  }
}

/** Recusa o pedido pendente: remove o usuário/perfil criado na solicitação. */
export async function recusarPendente(pessoaId: string): Promise<void> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/equipe/recusar', {
      method: 'POST',
      body: { pessoaId },
    })) as { ok?: boolean; error?: string }
    if (!res?.ok) throw new Error(res?.error || 'Não foi possível recusar o pedido.')
  } catch (error) {
    throw new Error(extrairErro(error, 'Não foi possível recusar o pedido.'))
  }
}

function extrairErro(error: unknown, fallback: string): string {
  const candidate = error as {
    status?: number
    response?: { message?: string; error?: string }
    message?: string
  }
  return (
    candidate?.response?.message ||
    candidate?.response?.error ||
    (typeof candidate?.message === 'string' && candidate.message ? candidate.message : '') ||
    fallback
  )
}
