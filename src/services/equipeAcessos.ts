/**
 * Equipe e Acessos — cadastro unificado pessoa ↔ usuário e ciclo de vida dos
 * acessos (só Gestor).
 *
 * A lista vem do hook de servidor GET /backend/v1/condutiva/equipe/acessos,
 * que junta pessoas + user_profiles + users e deriva a situação (pendente/
 * ativa do perfil; Inativo só de pessoas.ativo=false). Toda AÇÃO de escrita
 * (aprovar, recusar, apagar, desativar, reenviar senha) passa por hook com o
 * papel de Gestor resolvido NO SERVIDOR — as regras de API de users/
 * user_profiles continuam fechadas.
 * E-mails são best-effort: a falha NÃO recusa a operação e volta no resultado
 * para a tela mostrar.
 */
import pb from '@/lib/pocketbase/client'
import { toRemoteError, type PbRecord } from '@/services/remoteStore'

export interface EquipeCertificacao {
  nr: string
  validade: string
}

export interface EquipeMembro {
  /** id do cadastro unificado (coleção pessoas). */
  id: string
  nome: string
  email: string
  perfil: string
  tipo: 'Interno' | 'Parceiro'
  cidadeBase: string
  telefone: string
  /** NRs com validade, do campo certificacoes da pessoa. */
  nrs: EquipeCertificacao[]
  /** Situação do acesso, do status do user_profile vinculado. */
  situacao: 'Pendente' | 'Ativo' | 'Inativo'
  /** Status bruto do acesso: 'pendente' | 'ativa' | '' (sem acesso). */
  statusAcesso: 'pendente' | 'ativa' | ''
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

function mapMembroHook(m: MembroHook): EquipeMembro {
  const ativo = m.ativo !== false
  const status = m.status === 'pendente' ? 'pendente' : m.status === 'ativa' ? 'ativa' : ''
  // Situação do ACESSO (user_profiles.status): pendente → Pendente,
  // ativa → Ativo. Pessoa sem acesso (ou inativa no cadastro) → Inativo.
  const situacao: EquipeMembro['situacao'] = !ativo
    ? 'Inativo'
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

/** Lista a equipe com a situação do acesso, resolvida NO SERVIDOR. */
export async function listarEquipe(): Promise<EquipeMembro[]> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/equipe/acessos', {
      method: 'GET',
      body: {},
    })) as AcessosResponse
    return (Array.isArray(res?.membros) ? res.membros : []).map(mapMembroHook).filter((m) => m.id)
  } catch (error) {
    throw toRemoteError(error, 'Falha ao carregar a equipe.')
  }
}

/** Resultado de um e-mail best-effort, para a tela dar feedback honesto. */
export interface EmailResultado {
  enviado: boolean
  erro: string
}

function emailResultado(raw: unknown): EmailResultado {
  const obj = (raw ?? {}) as { ok?: boolean; erro?: string }
  return { enviado: obj.ok === true, erro: str(obj.erro) }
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

export interface EquipePessoaInput {
  nome: string
  email: string
  perfil: string
  tipo: 'Interno' | 'Parceiro'
  cidadeBase?: string
  telefone?: string
  nrs?: EquipeCertificacao[]
}

export interface EquipeCriarResult {
  emailEnviado: boolean
}

/** Cria pessoa + acesso (papel gestor validado no servidor). */
export async function criarPessoa(input: EquipePessoaInput): Promise<EquipeCriarResult> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/equipe/criar', {
      method: 'POST',
      body: {
        nome: input.nome.trim(),
        email: input.email.trim().toLowerCase(),
        perfil: input.perfil,
        tipo: input.tipo,
        cidadeBase: (input.cidadeBase ?? '').trim(),
        telefone: (input.telefone ?? '').trim(),
        nrs: (input.nrs ?? []).filter((cert) => cert.nr.trim()),
      },
    })) as { ok?: boolean; error?: string; emailEnviado?: boolean }
    if (res && res.ok) return { emailEnviado: Boolean(res.emailEnviado) }
    throw new Error(res?.error || 'Não foi possível criar a pessoa.')
  } catch (error) {
    throw new Error(extrairErro(error, 'Não foi possível criar a pessoa.'))
  }
}

/** Aprova o pedido pendente escolhendo o perfil (servidor valida o gestor). */
export async function aprovarPendente(
  pessoaId: string,
  perfil: PerfilAcesso,
): Promise<EmailResultado> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/equipe/aprovar', {
      method: 'POST',
      body: { pessoaId, perfil },
    })) as { ok?: boolean; emailAprovacao?: unknown; emailSenha?: unknown; error?: string }
    if (!res?.ok) throw new Error(res?.error || 'Não foi possível aprovar o pedido.')
    // O link de senha é o que a pessoa precisa de fato para entrar.
    return emailResultado(res.emailSenha ?? res.emailAprovacao)
  } catch (error) {
    throw new Error(extrairErro(error, 'Não foi possível aprovar o pedido.'))
  }
}

/** Recusa o pedido pendente: remove o usuário/perfil criado na solicitação. */
export async function recusarPendente(pessoaId: string): Promise<EmailResultado> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/equipe/recusar', {
      method: 'POST',
      body: { pessoaId },
    })) as { ok?: boolean; emailResultado?: unknown; falhas?: string[]; error?: string }
    if (!res?.ok) throw new Error(res?.error || 'Não foi possível recusar o pedido.')
    return emailResultado(res.emailResultado)
  } catch (error) {
    throw new Error(extrairErro(error, 'Não foi possível recusar o pedido.'))
  }
}

/** Desativa (ou reativa) a pessoa: pessoas.ativo=false mantém o cadastro/OS. */
export async function desativarPessoa(pessoaId: string, reativar = false): Promise<EmailResultado> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/equipe/desativar', {
      method: 'POST',
      body: { pessoaId, reativar },
    })) as { ok?: boolean; emailResultado?: unknown; error?: string }
    if (!res?.ok) throw new Error(res?.error || 'Não foi possível alterar a pessoa.')
    return emailResultado(res.emailResultado)
  } catch (error) {
    throw new Error(extrairErro(error, 'Não foi possível alterar a pessoa.'))
  }
}

/**
 * Apaga a pessoa — o SERVIDOR recusa (409) quando ela tem OS vinculada,
 * sugerindo Desativar.
 */
export async function apagarPessoa(pessoaId: string): Promise<void> {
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

/** Reenvia o e-mail nativo de link de senha (best-effort; a falha volta aqui). */
export async function reenviarLinkSenha(pessoaId: string): Promise<EmailResultado> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/equipe/reenviar-senha', {
      method: 'POST',
      body: { pessoaId },
    })) as { ok?: boolean; emailResultado?: unknown; error?: string }
    if (!res?.ok) throw new Error(res?.error || 'Não foi possível reenviar o link.')
    return emailResultado(res.emailResultado)
  } catch (error) {
    throw new Error(extrairErro(error, 'Não foi possível reenviar o link.'))
  }
}

/** Atualiza o cadastro da pessoa (coleção pessoas; Gestor/Líder podem). */
export async function atualizarPessoa(
  id: string,
  patch: Partial<EquipePessoaInput> & { ativo?: boolean },
): Promise<void> {
  const record: Record<string, unknown> = {}
  if (patch.nome !== undefined) record.nome = patch.nome.trim()
  if (patch.tipo !== undefined) record.tipo = patch.tipo
  if (patch.cidadeBase !== undefined) record.cidade_base = patch.cidadeBase.trim()
  if (patch.telefone !== undefined) record.telefone = patch.telefone.trim()
  if (patch.ativo !== undefined) record.ativo = patch.ativo
  if (patch.nrs !== undefined) {
    record.certificacoes = patch.nrs
      .filter((cert) => cert.nr.trim())
      .map((cert, index) => ({
        id: 'cert-' + index,
        type: cert.nr.trim(),
        expiresAt: cert.validade,
      }))
  }
  try {
    await pb.collection('pessoas').update(id, record, { requestKey: null })
  } catch (error) {
    throw toRemoteError(error, 'Falha ao atualizar a pessoa.')
  }
}

/** Utilitário interno para telas que precisam do registro bruto (evitar). */
export type { PbRecord }
