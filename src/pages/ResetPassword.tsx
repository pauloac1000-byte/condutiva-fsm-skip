import { useState, type FormEvent } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CheckCircle2, KeyRound, Loader2, TriangleAlert } from 'lucide-react'

import logo from '@/assets/logo-condutiva-fsm-d909b.png'
import pb from '@/lib/pocketbase/client'
import { clearAllPins } from '@/services/pinService'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const MIN_PASSWORD_LENGTH = 8
const INVALID_LINK_MESSAGE =
  'Este link é inválido ou expirou (ele vale por 30 minutos). Peça um novo link na tela de login.'

/**
 * Tela de criar nova senha, aberta pelo link do e-mail de redefinição
 * (rota /redefinir-senha?token=...). O token é validado pelo PocketBase.
 */
export function ResetPassword() {
  const [searchParams] = useSearchParams()
  const token = searchParams.get('token') ?? ''

  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [invalidLink, setInvalidLink] = useState(token === '')

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    setError('')

    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`A senha precisa ter pelo menos ${MIN_PASSWORD_LENGTH} caracteres.`)
      return
    }
    if (password !== confirmation) {
      setError('As duas senhas não são iguais.')
      return
    }

    setBusy(true)
    try {
      await pb.collection('users').confirmPasswordReset(token, password, confirmation)
      // Troca de senha apaga TODOS os PINs guardados neste aparelho (localStorage
      // apenas — a fila offline em IndexedDB não é tocada).
      clearAllPins()
      setDone(true)
    } catch (err) {
      const status = (err as { status?: number } | null)?.status
      if (status === 400) {
        // Token inválido ou expirado: o PocketBase recusa com 400.
        setInvalidLink(true)
      } else {
        setError('Não foi possível redefinir a senha. Tente novamente em instantes.')
      }
    } finally {
      setBusy(false)
    }
  }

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
          <h1 className="mt-6 text-xl font-semibold text-[#111311]">Criar nova senha</h1>
          <p className="mt-1 text-sm text-[#6B6B6B]">
            Escolha uma nova senha para entrar no Condutiva FSM.
          </p>
        </div>

        <div className="rounded-2xl border border-[#DFE3D4] bg-white p-6 shadow-sm">
          {done ? (
            <div className="space-y-4 text-center" role="status">
              <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-[#B9D232]/15">
                <CheckCircle2 className="size-6 text-[#4D7C0F]" aria-hidden="true" />
              </div>
              <div>
                <p className="font-semibold text-[#111311]">Senha redefinida</p>
                <p className="mt-1 text-sm text-[#6B6B6B]">
                  Use a nova senha para entrar no sistema.
                </p>
              </div>
              <Button
                type="button"
                className="w-full"
                onClick={() => window.location.assign('/login')}
              >
                Ir para o login
              </Button>
            </div>
          ) : invalidLink ? (
            <div className="space-y-4 text-center" role="alert">
              <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-red-50">
                <TriangleAlert className="size-6 text-red-700" aria-hidden="true" />
              </div>
              <p className="text-sm text-red-700">{INVALID_LINK_MESSAGE}</p>
              <Button
                type="button"
                variant="outline"
                className="w-full"
                onClick={() => window.location.assign('/login')}
              >
                Voltar ao login
              </Button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div className="space-y-2">
                <Label htmlFor="reset-password">Nova senha</Label>
                <Input
                  id="reset-password"
                  type="password"
                  autoComplete="new-password"
                  placeholder={`Mínimo de ${MIN_PASSWORD_LENGTH} caracteres`}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              <div className="space-y-2">
                <Label htmlFor="reset-password-confirm">Confirmar nova senha</Label>
                <Input
                  id="reset-password-confirm"
                  type="password"
                  autoComplete="new-password"
                  value={confirmation}
                  onChange={(e) => setConfirmation(e.target.value)}
                  required
                />
              </div>

              {error ? (
                <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                  {error}
                </p>
              ) : null}

              <Button type="submit" disabled={busy} className="w-full gap-2">
                {busy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Salvando…
                  </>
                ) : (
                  <>
                    <KeyRound className="size-4" aria-hidden="true" />
                    Salvar nova senha
                  </>
                )}
              </Button>
            </form>
          )}
        </div>
      </div>
    </div>
  )
}
