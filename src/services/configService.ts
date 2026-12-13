/**
 * Serviço de Configurações (tela só para o Gestor).
 *
 * - Leitura: GET /backend/v1/condutiva/config (hook configuracoes.pb.js) —
 *   o servidor resolve o papel; a resposta NUNCA traz segredo (só um sinal
 *   sim/não de que o SMTP está configurado).
 * - Escrita: POST /backend/v1/condutiva/config — só Gestor; o servidor recusa
 *   qualquer outro perfil com 403 e mensagem clara.
 * - Logo: upload do arquivo no registro da coleção configuracoes_gerais via
 *   multipart/form-data (pb.send com FormData); a URL da imagem vem do hook.
 */
import pb from '@/lib/pocketbase/client'
import { toRemoteError } from '@/services/remoteStore'

export interface SlaPrazos {
  Baixa: number
  Média: number
  Alta: number
  Crítica: number
}

export interface ConfigData {
  nomeEmpresa: string
  logoUrl: string | null
  sla: SlaPrazos
  smtpConfigurado: boolean
}

export interface ConfigSaveInput {
  nomeEmpresa: string
  sla: SlaPrazos
  /** Arquivo escolhido no input (só quando o usuário troca a logo). */
  logoFile?: File | null
  /** true quando o usuário removeu a logo atual. */
  logoRemovida?: boolean
}

export interface TestResult {
  ok: boolean
  /** Mensagem curta de resultado — nunca contém segredo. */
  mensagem: string
}

const CONFIG_ENDPOINT = '/backend/v1/condutiva/config'
const SLA_TEST_ENDPOINT = '/backend/v1/condutiva/config/test-sla'
const MAIL_TEST_ENDPOINT = '/backend/v1/condutiva/mail-test'

interface ApiConfig {
  nome_empresa?: unknown
  logo_url?: unknown
  smtp_configurado?: unknown
  sla_baixa?: unknown
  sla_media?: unknown
  sla_alta?: unknown
  sla_critica?: unknown
}

function dias(value: unknown, fallback: number): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) return fallback
  return Math.round(parsed)
}

function mapConfig(raw: ApiConfig | null | undefined): ConfigData {
  const data = raw ?? {}
  const logoUrl = typeof data.logo_url === 'string' && data.logo_url ? data.logo_url : null
  return {
    nomeEmpresa: typeof data.nome_empresa === 'string' ? data.nome_empresa : 'Condutiva',
    logoUrl,
    smtpConfigurado: data.smtp_configurado === true,
    sla: {
      Baixa: dias(data.sla_baixa, 10),
      Média: dias(data.sla_media, 7),
      Alta: dias(data.sla_alta, 3),
      Crítica: dias(data.sla_critica, 1),
    },
  }
}

export const configService = {
  async load(): Promise<ConfigData> {
    try {
      const raw = (await pb.send(CONFIG_ENDPOINT, {
        method: 'GET',
        requestKey: null,
      })) as ApiConfig | null
      return mapConfig(raw)
    } catch (error) {
      throw toRemoteError(error, 'Falha ao carregar as configurações.')
    }
  },

  async save(input: ConfigSaveInput): Promise<ConfigData> {
    const nome = input.nomeEmpresa.trim()
    if (!nome) throw new Error('Informe o nome da empresa.')
    for (const prioridade of ['Baixa', 'Média', 'Alta', 'Crítica'] as const) {
      const diasValue = input.sla[prioridade]
      if (!Number.isFinite(diasValue) || diasValue < 0) {
        throw new Error(`Prazo de SLA inválido para a prioridade ${prioridade}.`)
      }
    }
    const form = new FormData()
    form.append('nome_empresa', nome)
    form.append('sla_baixa', String(Math.round(input.sla.Baixa)))
    form.append('sla_media', String(Math.round(input.sla.Média)))
    form.append('sla_alta', String(Math.round(input.sla.Alta)))
    form.append('sla_critica', String(Math.round(input.sla.Crítica)))
    if (input.logoFile) form.append('logo', input.logoFile)
    if (input.logoRemovida) form.append('logo_removida', 'true')
    try {
      const raw = (await pb.send(CONFIG_ENDPOINT, {
        method: 'POST',
        body: form,
        requestKey: null,
      })) as ApiConfig | null
      return mapConfig(raw)
    } catch (error) {
      if ((error as { status?: number } | null)?.status === 403) {
        throw new Error('Somente o Gestor pode alterar as configurações.')
      }
      throw toRemoteError(error, 'Falha ao salvar as configurações.')
    }
  },

  /** Teste de IA: pergunta "ping" ao agente nativo e devolve o status. */
  async testarIa(): Promise<TestResult> {
    try {
      const raw = (await pb.send('/backend/v1/condutiva/assistant/chat', {
        method: 'POST',
        body: { orderId: '', message: 'ping', history: [] },
        requestKey: null,
      })) as { reply?: unknown; erro?: unknown } | null
      const reply = typeof raw?.reply === 'string' && raw.reply.trim() ? raw.reply.trim() : ''
      if (!reply) {
        return { ok: false, mensagem: 'O agente respondeu vazio — verifique a configuração da IA.' }
      }
      return {
        ok: true,
        mensagem: `IA respondendo (${new Date().toLocaleTimeString('pt-BR')}).`,
      }
    } catch (error) {
      const status = (error as { status?: number } | null)?.status
      if (status === 403) {
        return { ok: false, mensagem: 'Somente o Gestor pode testar a IA.' }
      }
      if (status === 503) {
        return { ok: false, mensagem: 'IA indisponível no momento (serviço sem resposta).' }
      }
      return { ok: false, mensagem: 'Falha ao chamar a IA. Verifique a conexão.' }
    }
  },

  /**
   * Teste de e-mail: chama a rota GET de teste do servidor (mesma configuração
   * SMTP do painel) e devolve o resultado HONESTO — ok=true confirma o envio;
   * ok=false traz o resumo do erro do SMTP (a tela nunca mostra host/usuário/
   * senha — o resumo é higienizado antes de exibir).
   */
  async testarEmail(): Promise<TestResult> {
    try {
      const raw = (await pb.send(MAIL_TEST_ENDPOINT, { requestKey: null })) as {
        ok?: unknown
        erro?: unknown
      } | null
      if (raw && raw.ok === true) {
        return {
          ok: true,
          mensagem: `E-mail de teste enviado (${new Date().toLocaleTimeString('pt-BR')}).`,
        }
      }
      const erro = raw && typeof raw.erro === 'string' ? raw.erro.trim() : ''
      return {
        ok: false,
        mensagem: erro ? `Falha no envio: ${erro}.` : 'Falha no envio do e-mail de teste.',
      }
    } catch (error) {
      const status = (error as { status?: number } | null)?.status
      if (status === 400 || status === 401 || status === 403) {
        return { ok: false, mensagem: 'Sessão expirada ou sem permissão para testar o e-mail.' }
      }
      return { ok: false, mensagem: 'Falha ao chamar o teste de e-mail. Verifique a conexão.' }
    }
  },

  /**
   * Teste do SLA da OS nova: grava e apaga uma OS de teste com a prioridade
   * Crítica; o servidor devolve o prazo que a OS teria (o prazo configurado
   * nesta tela). Nunca usa dados reais de cliente.
   */
  async testarSla(): Promise<TestResult> {
    try {
      const raw = (await pb.send(SLA_TEST_ENDPOINT, {
        method: 'POST',
        body: { prioridade: 'Crítica' },
        requestKey: null,
      })) as { ok?: unknown; prazo?: unknown; erro?: unknown } | null
      if (raw && raw.ok === true && typeof raw.prazo === 'string' && raw.prazo) {
        return { ok: true, mensagem: `Prazo aplicado na OS nova (Crítica): ${raw.prazo}.` }
      }
      return {
        ok: false,
        mensagem: raw && typeof raw.erro === 'string' ? raw.erro : 'Falha no teste do SLA.',
      }
    } catch (error) {
      const status = (error as { status?: number } | null)?.status
      if (status === 403) {
        return { ok: false, mensagem: 'Somente o Gestor pode testar o SLA.' }
      }
      return { ok: false, mensagem: 'Falha ao executar o teste do SLA.' }
    }
  },
}
