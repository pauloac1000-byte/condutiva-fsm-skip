import { useEffect, useState, type FormEvent } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import {
  Eye,
  EyeOff,
  Loader2,
  LogIn,
  Mail,
  MailQuestion,
  TriangleAlert,
  UserPlus,
  type LucideIcon,
} from 'lucide-react'

import logo from '@/assets/logo-condutiva-fsm-d909b.png'
import pb from '@/lib/pocketbase/client'
import { useProfile } from '@/contexts/ProfileContext'
import { solicitarAcesso } from '@/services/accessRequestService'
import { SESSION_EXPIRED_MESSAGE } from '@/services/authService'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

/**
 * Tela de login do Condutiva FSM (Skip Cloud, e-mail + senha).
 * Entrar destrava o app inteiro — nada de seletor de perfil simulado.
 *
 * Três passos na mesma tela: login, "Solicitar acesso" e "Recuperar senha"
 * (este último pede o e-mail em campo próprio e confirma de forma genérica —
 * nunca revela se o e-mail existe ou não).
 */
interface LoginProps {
  /** Sessão derrubada por 401: a mensagem inicial é "Sua sessão expirou". */
  sessionExpired?: boolean
}

type Modo = 'login' | 'solicitar' | 'recuperar'

export function Login({ sessionExpired = false }: LoginProps) {
  const { login, requestPasswordReset } = useProfile()
  const navigate = useNavigate()
  const location = useLocation()
  const from = (location.state as { from?: string } | null)?.from ?? '/'

  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  // Mensagem inicial: quando o app chegou aqui por 401 (sessão expirada), o
  // canal de erro da tela mostra "Sua sessão expirou" antes de qualquer digitação.
  // Sinal único: vem do ProfileContext (restoreSession detectou o 401) — sem
  // duplicar estado via location.state.
  const [error, setError] = useState(() => (sessionExpired ? SESSION_EXPIRED_MESSAGE : ''))
  useEffect(() => {
    if (sessionExpired) setError(SESSION_EXPIRED_MESSAGE)
  }, [sessionExpired])
  const [busy, setBusy] = useState<'login' | 'reset' | 'solicitar' | null>(null)

  // Estado do formulário "Solicitar acesso" (conta nasce Pendente).
  const [modo, setModo] = useState<Modo>('login')
  const [solicitacaoEnviada, setSolicitacaoEnviada] = useState(false)
  const [nome, setNome] = useState('')
  const [emailSolicitacao, setEmailSolicitacao] = useState('')
  const [empresa, setEmpresa] = useState('')
  const [senhaSolicitacao, setSenhaSolicitacao] = useState('')
  const [mostrarSenhaSolicitacao, setMostrarSenhaSolicitacao] = useState(false)

  // Estado do formulário "Recuperar senha": campo de e-mail PRÓPRIO do passo,
  // com confirmação genérica na tela (não revela se o e-mail existe).
  const [emailRecuperacao, setEmailRecuperacao] = useState('')
  const [recuperacaoEnviada, setRecuperacaoEnviada] = useState(false)

  // Estado do envio de e-mail no servidor (hook mail_status.pb.js): enquanto
  // não sabemos, a mensagem de redefinição fica neutra; sem SMTP, ela é
  // honesta — não dizemos que um e-mail foi enviado quando não sai.
  const [mailConfigured, setMailConfigured] = useState<boolean | null>(null)
  useEffect(() => {
    let active = true
    pb.send<{ emailConfigured?: boolean }>('/backend/v1/condutiva/mail-status', {})
      .then((res) => {
        if (active) setMailConfigured(Boolean(res?.emailConfigured))
      })
      .catch(() => {
        if (active) setMailConfigured(false)
      })
    return () => {
      active = false
    }
  }, [])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError('')
    setBusy('login')
    try {
      await login(email.trim(), password)
      navigate(from, { replace: true })
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível entrar.')
    } finally {
      setBusy(null)
    }
  }

  async function handleSolicitar(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (!nome.trim()) {
      setError('Informe seu nome.')
      return
    }
    if (!emailSolicitacao.trim()) {
      setError('Informe seu e-mail.')
      return
    }
    if (senhaSolicitacao.length < 8) {
      setError('A senha precisa ter pelo menos 8 caracteres.')
      return
    }
    setBusy('solicitar')
    try {
      await solicitarAcesso({
        nome,
        email: emailSolicitacao,
        empresa,
        senha: senhaSolicitacao,
      })
      setSolicitacaoEnviada(true)
      setSenhaSolicitacao('')
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível enviar a solicitação.')
    } finally {
      setBusy(null)
    }
  }

  async function handleReset(event: FormEvent) {
    event.preventDefault()
    setError('')
    if (!emailRecuperacao.trim()) {
      setError('Informe seu e-mail para receber as instruções.')
      return
    }
    setBusy('reset')
    try {
      // O PocketBase responde sucesso mesmo sem SMTP configurado — por isso a
      // confirmação na tela é genérica e o estado do SMTP é consultado à parte.
      await requestPasswordReset(emailRecuperacao.trim())
      setRecuperacaoEnviada(true)
    } catch (err) {
      // Falha genérica também aqui: o texto do servidor não vaza para a tela.
      setError(err instanceof Error ? err.message : 'Não foi possível enviar o e-mail.')
    } finally {
      setBusy(null)
    }
  }

  function trocarModo(proximo: Modo) {
    setModo(proximo)
    setError('')
    setSolicitacaoEnviada(false)
    setRecuperacaoEnviada(false)
  }

  const titulo =
    modo === 'solicitar'
      ? 'Solicitar acesso'
      : modo === 'recuperar'
        ? 'Recuperar senha'
        : 'Acesse sua conta'
  const subtitulo =
    modo === 'solicitar'
      ? 'Preencha seus dados e aguarde a aprovação do Gestor.'
      : modo === 'recuperar'
        ? 'Informe seu e-mail para receber o link de redefinição.'
        : 'Entre com o e-mail e a senha do Condutiva FSM.'

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center bg-[#F5F7EF] px-4 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center text-center">
          <img
            src={logo}
            alt="Condutiva tecnologia — Serviços FSM"
            width={280}
            height={160}
            className="h-auto w-auto max-h-28 object-contain"
            fetchPriority="high"
          />
          <h1 className="mt-6 text-xl font-semibold text-[#111311]">{titulo}</h1>
          <p className="mt-1 text-sm text-[#6B6B6B]">{subtitulo}</p>
        </div>

        {modo === 'solicitar' ? (
          <form
            onSubmit={handleSolicitar}
            className="rounded-2xl border border-[#DFE3D4] bg-white p-6 shadow-sm"
            noValidate
          >
            <SolicitarAcessoFields
              busy={busy === 'solicitar'}
              sent={solicitacaoEnviada}
              error={error}
              nome={nome}
              setNome={setNome}
              emailSolicitacao={emailSolicitacao}
              setEmailSolicitacao={setEmailSolicitacao}
              empresa={empresa}
              setEmpresa={setEmpresa}
              senhaSolicitacao={senhaSolicitacao}
              setSenhaSolicitacao={setSenhaSolicitacao}
              mostrarSenhaSolicitacao={mostrarSenhaSolicitacao}
              setMostrarSenhaSolicitacao={setMostrarSenhaSolicitacao}
              onVoltar={() => trocarModo('login')}
            />
          </form>
        ) : modo === 'recuperar' ? (
          <form
            onSubmit={handleReset}
            className="rounded-2xl border border-[#DFE3D4] bg-white p-6 shadow-sm"
            noValidate
          >
            <RecuperarSenhaFields
              busy={busy === 'reset'}
              sent={recuperacaoEnviada}
              error={error}
              email={emailRecuperacao}
              setEmail={setEmailRecuperacao}
              mailConfigured={mailConfigured}
              onVoltar={() => trocarModo('login')}
            />
          </form>
        ) : (
          <form
            onSubmit={handleSubmit}
            className="rounded-2xl border border-[#DFE3D4] bg-white p-6 shadow-sm"
            noValidate
          >
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="login-email">E-mail</Label>
                <Input
                  id="login-email"
                  type="email"
                  autoComplete="email"
                  placeholder="voce@empresa.com.br"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="login-password">Senha</Label>
                  <button
                    type="button"
                    onClick={() => trocarModo('recuperar')}
                    className="text-xs font-medium text-[#4D7C0F] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4D7C0F] focus-visible:ring-offset-2 focus-visible:ring-offset-white rounded"
                  >
                    Esqueci minha senha
                  </button>
                </div>
                <div className="relative">
                  <Input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    placeholder="Sua senha"
                    className="pr-10"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded text-[#6B6B6B] hover:text-[#111311] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4D7C0F]"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" aria-hidden="true" />
                    ) : (
                      <Eye className="size-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {error ? (
                <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </p>
              ) : null}

              <Button type="submit" disabled={busy !== null} className="w-full gap-2">
                {busy === 'login' ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Entrando…
                  </>
                ) : (
                  <>
                    <LogIn className="size-4" aria-hidden="true" />
                    Entrar
                  </>
                )}
              </Button>

              <p className="text-center text-sm text-[#6B6B6B]">
                Não tem conta?{' '}
                <button
                  type="button"
                  onClick={() => trocarModo('solicitar')}
                  className="font-medium text-[#4D7C0F] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4D7C0F] focus-visible:ring-offset-2 focus-visible:ring-offset-white rounded"
                >
                  Solicitar acesso
                </button>
              </p>
            </div>
          </form>
        )}
      </div>
    </div>
  )
}

interface SolicitarAcessoProps {
  busy: boolean
  sent: boolean
  error: string
  nome: string
  setNome: (v: string) => void
  emailSolicitacao: string
  setEmailSolicitacao: (v: string) => void
  empresa: string
  setEmpresa: (v: string) => void
  senhaSolicitacao: string
  setSenhaSolicitacao: (v: string) => void
  mostrarSenhaSolicitacao: boolean
  setMostrarSenhaSolicitacao: (v: boolean) => void
  onVoltar: () => void
}

/**
 * Formulário de "Solicitar acesso": nome, e-mail, empresa (opcional) e senha.
 * A conta nasce PENDENTE no servidor — o Gestor aprova depois. Segue o mesmo
 * visual do login (mesma borda, mesmos campos, botão verde da marca).
 */
function SolicitarAcessoFields(props: SolicitarAcessoProps) {
  if (props.sent) {
    return (
      <div className="space-y-4 text-center" role="status">
        <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-[#B9D232]/15">
          <Mail className="size-6 text-[#4D7C0F]" aria-hidden="true" />
        </div>
        <div>
          <p className="font-semibold text-[#111311]">Solicitação enviada</p>
          <p className="mt-1 text-sm text-[#6B6B6B]">
            Aguarde aprovação do Gestor. Você receberá a confirmação no e-mail informado.
          </p>
        </div>
        <Button type="button" variant="outline" className="w-full" onClick={props.onVoltar}>
          Voltar ao login
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="solicitar-nome">Nome</Label>
        <Input
          id="solicitar-nome"
          type="text"
          autoComplete="name"
          placeholder="Seu nome completo"
          value={props.nome}
          onChange={(e) => props.setNome(e.target.value)}
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="solicitar-email">E-mail</Label>
        <Input
          id="solicitar-email"
          type="email"
          autoComplete="email"
          placeholder="voce@empresa.com.br"
          value={props.emailSolicitacao}
          onChange={(e) => props.setEmailSolicitacao(e.target.value)}
          required
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="solicitar-empresa">
          Empresa <span className="text-xs text-[#9CA3AF]">(opcional)</span>
        </Label>
        <Input
          id="solicitar-empresa"
          type="text"
          autoComplete="organization"
          placeholder="Nome da empresa"
          value={props.empresa}
          onChange={(e) => props.setEmpresa(e.target.value)}
        />
      </div>

      <div className="space-y-2">
        <Label htmlFor="solicitar-senha">Senha</Label>
        <div className="relative">
          <Input
            id="solicitar-senha"
            type={props.mostrarSenhaSolicitacao ? 'text' : 'password'}
            autoComplete="new-password"
            placeholder="Mínimo de 8 caracteres"
            className="pr-10"
            value={props.senhaSolicitacao}
            onChange={(e) => props.setSenhaSolicitacao(e.target.value)}
            required
            minLength={8}
          />
          <button
            type="button"
            onClick={() => props.setMostrarSenhaSolicitacao(!props.mostrarSenhaSolicitacao)}
            aria-label={props.mostrarSenhaSolicitacao ? 'Ocultar senha' : 'Mostrar senha'}
            className="absolute inset-y-0 right-0 flex w-10 items-center justify-center rounded text-[#6B6B6B] hover:text-[#111311] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4D7C0F]"
          >
            {props.mostrarSenhaSolicitacao ? (
              <EyeOff className="size-4" aria-hidden="true" />
            ) : (
              <Eye className="size-4" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {props.error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {props.error}
        </p>
      ) : null}

      <Button type="submit" disabled={props.busy} className="w-full gap-2">
        {props.busy ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Enviando…
          </>
        ) : (
          <>
            <UserPlus className="size-4" aria-hidden="true" />
            Enviar solicitação
          </>
        )}
      </Button>

      <p className="text-center text-sm text-[#6B6B6B]">
        Já tem conta?{' '}
        <button
          type="button"
          onClick={props.onVoltar}
          className="font-medium text-[#4D7C0F] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4D7C0F] focus-visible:ring-offset-2 focus-visible:ring-offset-white rounded"
        >
          Voltar ao login
        </button>
      </p>
    </div>
  )
}

interface RecuperarSenhaProps {
  busy: boolean
  sent: boolean
  error: string
  email: string
  setEmail: (v: string) => void
  /** Estado do SMTP no servidor (null = ainda consultando). */
  mailConfigured: boolean | null
  onVoltar: () => void
}

/**
 * Passo "Recuperar senha": campo de e-mail próprio + confirmação GENÉRICA na
 * tela — nunca diz se o e-mail existe ou não. Sem SMTP configurado (estado
 * consultado no hook /backend/v1/condutiva/mail-status), o aviso é honesto:
 * não fingimos que um e-mail foi enviado quando ele não sai.
 */
function RecuperarSenhaFields(props: RecuperarSenhaProps) {
  if (props.sent) {
    return (
      <div className="space-y-4 text-center" role="status">
        {props.mailConfigured === false ? (
          <>
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-amber-100">
              <TriangleAlert className="size-6 text-amber-600" aria-hidden="true" />
            </div>
            <div>
              <p className="font-semibold text-[#111311]">Pedido registrado, e-mail não enviado</p>
              <p className="mt-1 text-sm text-[#6B6B6B]">
                O servidor ainda não tem envio de e-mail (SMTP) funcionando, então as instruções{' '}
                <strong>não chegam por e-mail</strong>. Solicite a redefinição ao administrador do
                sistema (Gestor).
              </p>
            </div>
          </>
        ) : (
          <>
            <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-[#B9D232]/15">
              <Mail className="size-6 text-[#4D7C0F]" aria-hidden="true" />
            </div>
            <div>
              <p className="font-semibold text-[#111311]">Verifique seu e-mail</p>
              <p className="mt-1 text-sm text-[#6B6B6B]">
                Se o e-mail informado estiver cadastrado, você receberá um link para criar uma nova
                senha em instantes.
              </p>
            </div>
          </>
        )}
        <Button type="button" variant="outline" className="w-full" onClick={props.onVoltar}>
          Voltar ao login
        </Button>
      </div>
    )
  }

  return (
    <div className="space-y-4">
      <div className="space-y-2">
        <Label htmlFor="recuperar-email">E-mail</Label>
        <Input
          id="recuperar-email"
          type="email"
          autoComplete="email"
          inputMode="email"
          placeholder="voce@empresa.com.br"
          value={props.email}
          onChange={(e) => props.setEmail(e.target.value)}
          required
        />
      </div>

      {props.error ? (
        <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
          {props.error}
        </p>
      ) : null}

      <Button type="submit" disabled={props.busy} className="w-full gap-2">
        {props.busy ? (
          <>
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Enviando…
          </>
        ) : (
          <>
            <MailQuestion className="size-4" aria-hidden="true" />
            Enviar link de redefinição
          </>
        )}
      </Button>

      <p className="text-center text-sm text-[#6B6B6B]">
        Lembrou a senha?{' '}
        <button
          type="button"
          onClick={props.onVoltar}
          className="font-medium text-[#4D7C0F] hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#4D7C0F] focus-visible:ring-offset-2 focus-visible:ring-offset-white rounded"
        >
          Voltar ao login
        </button>
      </p>
    </div>
  )
}
