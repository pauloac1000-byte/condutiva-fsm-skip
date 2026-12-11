import { useEffect, useRef, useState } from 'react'
import { Delete, Fingerprint, Loader2, Lock, ShieldAlert, Unlock } from 'lucide-react'

import logo from '@/assets/logo-condutiva-fsm-d909b.png'
import { useProfile } from '@/contexts/ProfileContext'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import {
  PIN_MAX_ATTEMPTS,
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  biometrySupport,
  pinLocked,
  registerPinFailure,
  verifyBiometry,
  verifyPin,
} from '@/services/pinService'
import { isDeviceOffline } from '@/services/authService'

/**
 * Tela "Destravar com PIN" — aparece quando o aparelho já tem sessão guardada
 * e está sem sinal (ou a revalidação falhou por rede, nunca por 401).
 * O PIN correto restaura a sessão offline já validada; nada é enviado ao servidor.
 */

export function UnlockScreen() {
  const { unlockOfflineSession } = useProfile()
  const [pin, setPin] = useState('')
  const [error, setError] = useState('')
  const [attempts, setAttempts] = useState(0)
  const [busy, setBusy] = useState(false)
  const [biometry, setBiometry] = useState<'unavailable' | 'available' | 'registered'>(
    'unavailable',
  )
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    inputRef.current?.focus()
  }, [])

  useEffect(() => {
    let active = true
    biometrySupport().then((support) => {
      if (active) setBiometry(support)
    })
    return () => {
      active = false
    }
  }, [])

  const locked = pinLocked() || attempts >= PIN_MAX_ATTEMPTS

  useEffect(() => {
    if (locked && biometry === 'registered') setBiometry('available')
  }, [locked, biometry])

  async function handleBiometry() {
    if (busy || locked) return
    setError('')
    setBusy(true)
    try {
      const ok = await verifyBiometry()
      if (ok) {
        await unlockOfflineSession()
        return
      }
      setError('Biometria não confirmada. Use o PIN de reserva.')
    } finally {
      setBusy(false)
    }
  }

  function pressDigit(digit: string) {
    if (busy || locked) return
    setError('')
    setPin((current) => (current.length >= PIN_MAX_LENGTH ? current : current + digit))
  }

  async function handleUnlockWith(candidate: string) {
    if (busy || locked) return
    setError('')
    setBusy(true)
    try {
      const ok = await verifyPin(candidate)
      if (ok) {
        await unlockOfflineSession()
        return
      }
      const next = registerPinFailure()
      setAttempts(next)
      setPin('')
      if (next >= PIN_MAX_ATTEMPTS) {
        setError(
          'PIN bloqueado após 5 tentativas. Conecte-se à internet para desbloquear e entrar com e-mail e senha.',
        )
      } else {
        setError(`PIN incorreto. Tentativa ${next} de ${PIN_MAX_ATTEMPTS}.`)
      }
    } catch {
      setError('Não foi possível verificar o PIN. Tente novamente.')
    } finally {
      setBusy(false)
    }
  }

  function eraseDigit() {
    if (busy) return
    setError('')
    setPin((current) => current.slice(0, -1))
  }

  const showBiometry = biometry === 'registered'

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
          />
          <h1 className="mt-6 text-xl font-semibold text-[#111311]">Destravar com PIN</h1>
          <p className="mt-1 text-sm text-[#6B6B6B]">
            {isDeviceOffline()
              ? 'Você está sem conexão. Digite o PIN deste aparelho para continuar de onde parou.'
              : 'Digite o PIN deste aparelho para continuar de onde parou.'}
          </p>
        </div>

        <div className="rounded-2xl border border-[#DFE3D4] bg-white p-6 shadow-sm">
          {locked ? (
            <div className="space-y-4 text-center" role="alert">
              <div className="mx-auto flex size-12 items-center justify-center rounded-full bg-red-100">
                <ShieldAlert className="size-6 text-red-600" aria-hidden="true" />
              </div>
              <div>
                <p className="font-semibold text-[#111311]">Tela bloqueada</p>
                <p className="mt-1 text-sm text-[#6B6B6B]">
                  Você errou o PIN {PIN_MAX_ATTEMPTS} vezes. Conecte o aparelho à internet para
                  desbloquear e entrar com e-mail e senha.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2 text-xs font-medium text-[#6B6B6B]">
                <Lock className="size-3.5" aria-hidden="true" />
                Aguardando reconexão…
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex flex-col items-center gap-2">
                <Input
                  ref={inputRef}
                  type="password"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  enterKeyHint="done"
                  aria-label="PIN de desbloqueio (4 a 6 dígitos)"
                  placeholder="• • • •"
                  className="text-center text-lg tracking-[0.4em]"
                  value={pin}
                  maxLength={PIN_MAX_LENGTH}
                  onChange={(e) => {
                    const digits = e.target.value.replace(/\D/g, '').slice(0, PIN_MAX_LENGTH)
                    setPin(digits)
                    setError('')
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault()
                      void handleUnlockWith(pin)
                    }
                  }}
                />
                <p className="text-xs text-[#6B6B6B]">PIN de 4 a 6 dígitos deste aparelho</p>
                {error ? (
                  <p role="alert" className="text-sm text-red-700">
                    {error}
                  </p>
                ) : null}
              </div>

              <div className="grid grid-cols-3 gap-2" aria-label="Teclado numérico">
                {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((digit) => (
                  <Button
                    key={digit}
                    type="button"
                    variant="outline"
                    className="h-12 text-lg"
                    onClick={() => pressDigit(digit)}
                    disabled={busy || locked}
                    aria-label={`Dígito ${digit}`}
                  >
                    {digit}
                  </Button>
                ))}
                <Button
                  type="button"
                  variant="outline"
                  className="h-12"
                  onClick={handleBiometry}
                  disabled={busy || locked || !showBiometry}
                  aria-label="Desbloquear com biometria"
                >
                  <Fingerprint className="size-5" aria-hidden="true" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-12 text-lg"
                  onClick={() => pressDigit('0')}
                  disabled={busy || locked}
                  aria-label="Dígito 0"
                >
                  0
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  className="h-12"
                  onClick={eraseDigit}
                  disabled={busy}
                  aria-label="Apagar último dígito"
                >
                  <Delete className="size-5" aria-hidden="true" />
                </Button>
              </div>

              <Button
                type="button"
                className="w-full gap-2 bg-[#4D7C0F] text-white hover:bg-[#3F660C]"
                onClick={() => void handleUnlockWith(pin)}
                disabled={busy || locked || pin.length < PIN_MIN_LENGTH}
              >
                <Unlock className="size-4" aria-hidden="true" />
                Destravar
              </Button>

              {showBiometry ? (
                <Button
                  type="button"
                  variant="ghost"
                  className="w-full gap-2 text-[#4D7C0F]"
                  onClick={handleBiometry}
                  disabled={busy || locked}
                >
                  <Fingerprint className="size-4" aria-hidden="true" />
                  Usar biometria do aparelho
                </Button>
              ) : null}

              {busy ? (
                <p
                  className="flex items-center justify-center gap-2 text-sm text-[#6B6B6B]"
                  role="status"
                >
                  <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                  Verificando…
                </p>
              ) : null}
            </div>
          )}
        </div>

        <p className="mt-6 flex items-center justify-center gap-2 text-center text-xs text-[#6B6B6B]">
          <Unlock className="size-3.5 shrink-0" aria-hidden="true" />
          O PIN destrava a sessão já validada neste aparelho — ele não substitui sua senha.
        </p>
      </div>
    </div>
  )
}
