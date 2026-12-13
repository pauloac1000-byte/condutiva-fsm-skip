/**
 * Usuários — cadastro e gestão de acesso direto na tela (só Gestor).
 *
 * Contrato com o hook de servidor pocketbase/hooks/usuarios.pb.js (rotas
 * /backend/v1/condutiva/usuarios/*, papel de Gestor resolvido NO SERVIDOR — as
 * regras de API de users/user_profiles continuam fechadas).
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
  /**
   * id do cadastro em pessoas — para pedidos pendentes sem cadastro
   * (solicitar-acesso), vem como "perfil:<id>" e o servidor sabe tratar.
   */
  id: string
  nome: string
  email: string
  /** Papel do acesso: gestor | lider | comercial | tecnico | parceiro. */
  papel: string
  tipo: 'Interno' | 'Parceiro'
  cidadeBase: string
  telefone: string
  /** NRs com validade, do campo certificacoes da pessoa. */
  certificacoes: UsuarioCertificacao[]
  /** Situação do acesso derivada no cliente a partir do status do perfil. */
  situacao: UsuarioSituacao
  /** Status bruto do acesso: 'pendente' | 'ativa' | 'desativada' | '' (sem acesso). */
  statusAcesso: 'pendente' | 'ativa' | 'desativada' | ''
  /** Verdadeiro quando o servidor achou OS vinculada a esta pessoa. */
  possuiOs: boolean
  /** Verdadeiro quando existe login (user) pendente ou ativo. */
  temAcesso: boolean
  /** id do registro users, quando há login. */
  userId: string
  /** id do registro user_profiles, quando há acesso. */
  perfilId: string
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
  papel?: string
  tipo?: string
  cidadeBase?: string
  telefone?: string
  ativo?: boolean
  statusAcesso?: string
  temAcesso?: boolean
  possuiOs?: boolean
  userId?: string
  perfilId?: string
  certificacoes?: Array<{ tipo?: string; validade?: string }>
}

interface MembrosResponse {
  membros?: MembroHook[]
}

function mapUsuario(m: MembroHook): UsuarioItem {
  const ativo = m.ativo !== false
  const status = str(m.statusAcesso)
  const statusNormalizado =
    status === 'pendente' || status === 'ativa' || status === 'desativada' ? status : ''
  // Desativado: perfil marcado "desativada" OU pessoa inativa no cadastro.
  // Pendente: pedido aguardando aprovação. Ativo: acesso liberado.
  const situacao: UsuarioSituacao =
    statusNormalizado === 'desativada' || !ativo
      ? 'Desativado'
      : statusNormalizado === 'pendente'
        ? 'Pendente'
        : statusNormalizado === 'ativa'
          ? 'Ativo'
          : 'Inativo'
  return {
    id: str(m.id),
    nome: str(m.nome),
    email: str(m.email),
    papel: str(m.papel),
    tipo: str(m.tipo) === 'Parceiro' ? 'Parceiro' : 'Interno',
    cidadeBase: str(m.cidadeBase),
    telefone: str(m.telefone),
    certificacoes: (Array.isArray(m.certificacoes) ? m.certificacoes : [])
      .map((cert) => ({ nr: str(cert?.tipo), validade: str(cert?.validade) }))
      .filter((cert) => cert.nr),
    situacao,
    statusAcesso: statusNormalizado,
    possuiOs: m.possuiOs === true,
    temAcesso: m.temAcesso === true,
    userId: str(m.userId),
    perfilId: str(m.perfilId),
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

/** Lista os usuários com a situação do acesso, resolvida NO SERVIDOR. */
export async function listarUsuarios(): Promise<UsuarioItem[]> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/usuarios/lista', {
      method: 'GET',
      body: {},
    })) as MembrosResponse
    return (Array.isArray(res?.membros) ? res.membros : []).map(mapUsuario).filter((m) => m.id)
  } catch (error) {
    throw toRemoteError(error, 'Falha ao carregar os usuários.')
  }
}

export interface UsuarioInput {
  nome: string
  email: string
  /** Papel do acesso: gestor | lider | comercial | tecnico | parceiro. */
  papel: string
  /** Obrigatória na criação (mín. 8), validada também no servidor. */
  senha: string
  tipo?: 'Interno' | 'Parceiro'
  cidadeBase?: string
  telefone?: string
  certificacoes?: UsuarioCertificacao[]
}

/** Cria pessoa + usuário + perfil com a senha definida na tela (sem e-mail). */
export async function criarUsuario(input: UsuarioInput): Promise<void> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/usuarios/criar', {
      method: 'POST',
      body: {
        nome: input.nome.trim(),
        email: input.email.trim().toLowerCase(),
        papel: input.papel,
        senha: input.senha,
        tipo: input.tipo ?? 'Interno',
        cidadeBase: (input.cidadeBase ?? '').trim(),
        telefone: (input.telefone ?? '').trim(),
        nrs: (input.certificacoes ?? []).filter((cert) => cert.nr.trim()),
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
  /** Papel do acesso: gestor | lider | comercial | tecnico | parceiro. */
  papel?: string
  /** Opcional na edição: em branco mantém a senha atual. Nunca é exibida. */
  senha?: string
  tipo?: 'Interno' | 'Parceiro'
  cidadeBase?: string
  telefone?: string
  certificacoes?: UsuarioCertificacao[]
}

/** Altera nome/e-mail/papel/senha do usuário direto na tela (sem e-mail). */
export async function atualizarUsuario(pessoaId: string, patch: UsuarioPatch): Promise<void> {
  const body: Record<string, unknown> = { pessoaId }
  if (patch.nome !== undefined) body.nome = patch.nome.trim()
  if (patch.email !== undefined) body.email = patch.email.trim().toLowerCase()
  if (patch.papel !== undefined) body.papel = patch.papel
  if (patch.senha) body.senha = patch.senha
  if (patch.tipo !== undefined) body.tipo = patch.tipo
  if (patch.cidadeBase !== undefined) body.cidadeBase = patch.cidadeBase.trim()
  if (patch.telefone !== undefined) body.telefone = patch.telefone.trim()
  if (patch.certificacoes !== undefined)
    body.nrs = patch.certificacoes.filter((cert) => cert.nr.trim())
  try {
    const res = (await pb.send('/backend/v1/condutiva/usuarios/atualizar', {
      method: 'POST',
      body,
    })) as { ok?: boolean; error?: string }
    if (!res?.ok) throw new Error(res?.error || 'Não foi possível salvar o usuário.')
  } catch (error) {
    throw new Error(extrairErro(error, 'Não foi possível salvar o usuário.'))
  }
}

/**
 * Ativa/desativa o ACESSO: user_profiles.status = "ativa" | "desativada" —
 * o servidor bloqueia o login da conta desativada.
 */
export async function alternarAtivoUsuario(pessoaId: string, desativar: boolean): Promise<void> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/usuarios/status', {
      method: 'POST',
      body: { pessoaId, desativar },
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
    const res = (await pb.send('/backend/v1/condutiva/usuarios/apagar', {
      method: 'POST',
      body: { pessoaId },
    })) as { ok?: boolean; error?: string }
    if (!res?.ok) throw new Error(res?.error || 'Não foi possível apagar.')
  } catch (error) {
    throw new Error(extrairErro(error, 'Não foi possível apagar.'))
  }
}

/**
 * Aprova o pedido pendente escolhendo o papel e definindo a senha NA TELA
 * (sem e-mail). O servidor aceita pessoaId no formato "perfil:<id>".
 */
export async function aprovarPendente(
  pessoaId: string,
  papel: PerfilAcesso,
  senha: string,
): Promise<void> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/usuarios/atualizar', {
      method: 'POST',
      body: { pessoaId, papel, senha },
    })) as { ok?: boolean; error?: string }
    if (!res?.ok) throw new Error(res?.error || 'Não foi possível aprovar o pedido.')
  } catch (error) {
    throw new Error(extrairErro(error, 'Não foi possível aprovar o pedido.'))
  }
}

/** Recusa o pedido pendente: remove o usuário/perfil criado na solicitação. */
export async function recusarPendente(pessoaId: string): Promise<void> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/usuarios/apagar', {
      method: 'POST',
      body: { pessoaId },
    })) as { ok?: boolean; error?: string }
    if (!res?.ok) throw new Error(res?.error || 'Não foi possível recusar o pedido.')
  } catch (error) {
    throw new Error(extrairErro(error, 'Não foi possível recusar o pedido.'))
  }
}
