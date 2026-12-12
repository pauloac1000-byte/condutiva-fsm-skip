/**
 * Equipe e Acessos — cadastro unificado pessoa ↔ usuário.
 *
 * A lista lê pessoas + user_profiles direto do PocketBase (leitura autenticada)
 * e junta os cadastros por e-mail (mesma chave da migração de unificação).
 * A criação NÃO toca users/user_profiles do navegador — chama o hook de
 * servidor que cria pessoa + acesso com autorização elevada e dispara o
 * e-mail de definição de senha (best-effort).
 */
import pb from '@/lib/pocketbase/client'
import { isOfflineError, toRemoteError, type PbRecord } from '@/services/remoteStore'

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
}

function str(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function nrsOf(record: PbRecord): EquipeCertificacao[] {
  const raw = record.certificacoes
  if (!Array.isArray(raw)) return []
  return raw
    .map((item) => {
      const obj = (item ?? {}) as Record<string, unknown>
      return { nr: str(obj.type || obj.nr), validade: str(obj.expiresAt || obj.validade) }
    })
    .filter((cert) => cert.nr)
}

function mapPessoa(record: PbRecord, statusAcesso: string): EquipeMembro {
  const ativo = record.ativo !== false
  // Situação do ACESSO (user_profiles.status): pendente → Pendente,
  // ativa → Ativo. Pessoa sem acesso (ou inativa no cadastro) → Inativo.
  const situacao: EquipeMembro['situacao'] = !ativo
    ? 'Inativo'
    : statusAcesso === 'pendente'
      ? 'Pendente'
      : statusAcesso === 'ativa'
        ? 'Ativo'
        : 'Inativo'
  return {
    id: record.id,
    nome: str(record.nome),
    email: str(record.email),
    perfil: str(record.perfil_login),
    tipo: str(record.tipo) === 'Parceiro' ? 'Parceiro' : 'Interno',
    cidadeBase: str(record.cidade_base),
    telefone: str(record.telefone),
    nrs: nrsOf(record),
    situacao,
  }
}

/** Situação do acesso de cada e-mail, resolvida NO SERVIDOR (user_profiles
 * não é listável pelo Gestor: regra user = @request.auth.id). */
interface AcessoInfo {
  status: string
  role: string
}

interface AcessosResponse {
  ok?: boolean
  acessos?: Record<string, Partial<AcessoInfo>>
}

async function carregarAcessos(): Promise<Record<string, AcessoInfo>> {
  try {
    const res = (await pb.send('/backend/v1/condutiva/equipe/acessos', {
      method: 'GET',
      body: {},
    })) as AcessosResponse
    const acessos = res?.acessos ?? {}
    const normalizados: Record<string, AcessoInfo> = {}
    for (const [email, info] of Object.entries(acessos)) {
      normalizados[email] = { status: info?.status ?? '', role: info?.role ?? '' }
    }
    return normalizados
  } catch {
    // Falha ao carregar acessos: a lista segue com Inativo como situação.
    return {}
  }
}

/** Lista o cadastro unificado (coleção pessoas) com a situação do acesso. */
export async function listarEquipe(): Promise<EquipeMembro[]> {
  try {
    const [pessoas, acessos] = await Promise.all([
      pb.collection('pessoas').getFullList({
        sort: 'nome',
        requestKey: null,
      }) as unknown as Promise<PbRecord[]>,
      carregarAcessos(),
    ])
    return pessoas.map((record) => {
      const email = str(record.email).trim().toLowerCase()
      const acesso = acessos[email]
      const membro = mapPessoa(record, acesso?.status ?? '')
      // O papel real do login (user_profiles.role) vence o perfil_login herdado.
      if (acesso?.role) membro.perfil = acesso.role
      return membro
    })
  } catch (error) {
    throw toRemoteError(error, 'Falha ao carregar a equipe.')
  }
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
  if (isOfflineError(null)) {
    // segue: o pb.send abaixo distingue rede com erro real
  }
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
    const candidate = error as { status?: number; response?: { message?: string; error?: string } }
    const message = candidate?.response?.message || candidate?.response?.error
    if (message) throw new Error(message)
    throw error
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
