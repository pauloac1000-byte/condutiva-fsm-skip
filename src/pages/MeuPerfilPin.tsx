/**
 * Seção "PIN de acesso" da tela "Meu perfil" — criar, trocar ou remover o PIN
 * que destrava o app offline neste aparelho. Aparece APENAS para Técnico e
 * Parceiro: Gestor, Líder e Comercial não têm PIN nem tela de PIN. O PIN fica
 * no aparelho (hash SHA-256 + salt) e nunca vai ao servidor.
 */

import { useEffect, useState, type FormEvent } from 'react'
import { KeyRound } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { authService, friendlyAuthError } from '@/services/authService'
import {
  PIN_MAX_ATTEMPTS,
  PIN_MAX_LENGTH,
  clearPin,
  isValidPinFormat,
  pinExistsFor,
  pinOfflineBlockReason,
  resetPinAttempts,
  setPin,
  verifyPin,
} from '@/services/pinService'

export const PIN_ALLOWED_ROLES = ['tecnico', 'parceiro'] as const

interface MeuPerfilPinProps {
  /** Papel efetivo do usuário (modo demo incluído). */
  profile: string
}

function onlyDigits(value: string): string {
  return value.replace(/\D/g, '').slice(0, PIN_MAX_LENGTH)
}

export function MeuPerfilPin({ profile }: MeuPerfilPinProps) {
  const userId = typeof pb.authStore.record?.id === 'string' ? pb.authStore.record.id : ''
  const email = String(pb.authStore.record?.email ?? '')
  const allowed = (PIN_ALLOWED_ROLES as readonly string[]).includes(profile)
  const [hasPin, setHasPin] = useState(false)
  const [blockReason, setBlockReason] = useState<'expirado' | 'bloqueado' | null>(null)
  const [currentPin, setCurrentPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [password, setPassword] = useState('')
  const [usePassword, setUsePassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!allowed) return
    setHasPin(userId ? pinExistsFor(userId) : false)
    setBlockReason(userId ? pinOfflineBlockReason(userId) : null)
    setCurrentPin('')
    setNewPin('')
    setConfirmPin('')
    setPassword('')
    setUsePassword(false)
    setError('')
  }, [allowed, userId, profile])

  if (!allowed) {
    return (
      <p className="text-sm text-muted-foreground">
        O PIN de acesso offline está disponível apenas para Técnico e Parceiro.
      </p>
    )
  }

  /** Confirma a identidade: PIN atual, ou senha quando o PIN foi esquecido. */
  async function confirmIdentity(): Promise<boolean> {
    if (usePassword) {
      if (!password) return false
      try {
        await authService.login(email, password)
      } catch (err) {
        throw new Error(friendlyAuthError(err))
      }
      return true
    }
    if (!isValidPinFormat(currentPin)) return false
    return verifyPin(currentPin, userId)
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (busy) return
    setError('')
    setBusy(true)
    try {
      if (!isValidPinFormat(newPin)) {
        setError(`O PIN deve ter exatamente ${PIN_MAX_LENGTH} dígitos.`)
        return
      }
      if (newPin !== confirmPin) {
        setError('Os PINs não conferem.')
        return
      }
      if (hasPin && !(await confirmIdentity())) {
        setError(usePassword ? 'Informe sua senha.' : 'PIN atual incorreto.')
        return
      }
      await setPin(newPin, userId)
      resetPinAttempts(userId)
      toast({
        title: hasPin ? 'PIN alterado' : 'PIN criado',
        description: 'Use o PIN para abrir o app sem internet neste aparelho.',
      })
      setHasPin(true)
      setBlockReason(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível salvar o PIN.')
    } finally {
      setBusy(false)
    }
  }

  async function handleRemove() {
    if (busy) return
    setError('')
    setBusy(true)
    try {
      if (!(await confirmIdentity())) {
        setError(usePassword ? 'Informe sua senha.' : 'PIN atual incorreto.')
        return
      }
      clearPin(userId)
      toast({
        title: 'PIN removido',
        description: 'Sem PIN, o app exige internet para entrar quando a sessão cair.',
      })
      setHasPin(false)
      setBlockReason(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível remover o PIN.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="rounded-xl border bg-card p-4 sm:p-6" aria-labelledby="pin-access-title">
      <h2 id="pin-access-title" className="flex items-center gap-2 font-semibold">
        <KeyRound className="size-5" aria-hidden="true" />
        PIN de acesso
      </h2>
      <p className="mt-1 text-sm text-muted-foreground">
        {hasPin
          ? 'Este aparelho já tem PIN de 6 dígitos. Altere, troque ou remova quando quiser.'
          : 'Crie um PIN de 6 dígitos para abrir o app sem internet neste aparelho.'}
      </p>

      {blockReason ? (
        <p role="status" className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800">
          {blockReason === 'expirado'
            ? 'O PIN expirou (7 dias sem internet): entre com e-mail e senha para renovar.'
            : `O PIN está bloqueado após ${PIN_MAX_ATTEMPTS} tentativas erradas: entre com e-mail e senha para desbloquear.`}
        </p>
      ) : null}

      <form onSubmit={handleSubmit} className="mt-4 space-y-4" noValidate>
        {hasPin && !usePassword ? (
          <div className="space-y-2">
            <Label htmlFor="pin-access-current">PIN atual</Label>
            <Input
              id="pin-access-current"
              type="password"
              inputMode="numeric"
              autoComplete="off"
              maxLength={PIN_MAX_LENGTH}
              value={currentPin}
              onChange={(e) => {
                setCurrentPin(onlyDigits(e.target.value))
                setError('')
              }}
            />
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 text-[#4D7C0F]"
              onClick={() => {
                setUsePassword(true)
                setError('')
              }}
            >
              Esqueci o PIN — usar minha senha
            </Button>
          </div>
        ) : null}

        {hasPin && usePassword ? (
          <div className="space-y-2">
            <Label htmlFor="pin-access-password">Senha</Label>
            <Input
              id="pin-access-password"
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => {
                setPassword(e.target.value)
                setError('')
              }}
            />
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 text-[#4D7C0F]"
              onClick={() => {
                setUsePassword(false)
                setError('')
              }}
            >
              Usar o PIN atual
            </Button>
          </div>
        ) : null}

        <div className="space-y-2">
          <Label htmlFor="pin-access-new">{hasPin ? 'Novo PIN' : 'PIN'}</Label>
          <Input
            id="pin-access-new"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={PIN_MAX_LENGTH}
            placeholder={`${PIN_MAX_LENGTH} dígitos`}
            value={newPin}
            onChange={(e) => {
              setNewPin(onlyDigits(e.target.value))
              setError('')
            }}
          />
        </div>

        <div className="space-y-2">
          <Label htmlFor="pin-access-confirm">Confirmar PIN</Label>
          <Input
            id="pin-access-confirm"
            type="password"
            inputMode="numeric"
            autoComplete="off"
            maxLength={PIN_MAX_LENGTH}
            value={confirmPin}
            onChange={(e) => {
              setConfirmPin(onlyDigits(e.target.value))
              setError('')
            }}
          />
        </div>

        {error ? (
          <p role="alert" className="text-sm text-red-700">
            {error}
          </p>
        ) : null}

        <div className="flex flex-wrap items-center justify-between gap-2">
          {hasPin ? (
            <Button
              type="button"
              variant="outline"
              className="text-[#C62828]"
              disabled={busy}
              onClick={() => void handleRemove()}
            >
              Remover PIN
            </Button>
          ) : (
            <span />
          )}
          <Button
            type="submit"
            disabled={busy}
            className="bg-[#4D7C0F] text-white hover:bg-[#3F660C]"
          >
            {hasPin ? 'Salvar novo PIN' : 'Criar PIN'}
          </Button>
        </div>
      </form>
    </section>
  )
}
