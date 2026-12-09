import { useEffect, useState, type FormEvent } from 'react'

import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { toast } from '@/hooks/use-toast'
import pb from '@/lib/pocketbase/client'
import { authService, friendlyAuthError } from '@/services/authService'
import {
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  clearPin,
  isValidPinFormat,
  pinExistsFor,
  resetPinAttempts,
  setPin,
  verifyPin,
} from '@/services/pinService'

/**
 * "PIN de acesso" — gerenciado online pelo menu do usuário: criar, alterar
 * (pede o PIN atual, ou a senha se o PIN foi esquecido) e remover.
 * Tudo fica no aparelho; o PIN nunca vai ao servidor.
 */

interface PinAccessDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
}

function onlyDigits(value: string): string {
  return value.replace(/\D/g, '').slice(0, PIN_MAX_LENGTH)
}

export function PinAccessDialog({ open, onOpenChange }: PinAccessDialogProps) {
  const userId = typeof pb.authStore.record?.id === 'string' ? pb.authStore.record.id : ''
  const email = String(pb.authStore.record?.email ?? '')
  const [hasPin, setHasPin] = useState(false)
  const [currentPin, setCurrentPin] = useState('')
  const [newPin, setNewPin] = useState('')
  const [confirmPin, setConfirmPin] = useState('')
  const [password, setPassword] = useState('')
  const [usePassword, setUsePassword] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  useEffect(() => {
    if (!open) return
    setHasPin(userId ? pinExistsFor(userId) : false)
    setCurrentPin('')
    setNewPin('')
    setConfirmPin('')
    setPassword('')
    setUsePassword(false)
    setError('')
  }, [open, userId])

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
        setError(`O PIN deve ter de ${PIN_MIN_LENGTH} a ${PIN_MAX_LENGTH} dígitos.`)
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
      onOpenChange(false)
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
        description: 'Sem PIN, o app abre sem internet direto na sessão deste aparelho.',
      })
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível remover o PIN.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={(value) => !busy && onOpenChange(value)}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>PIN de acesso</DialogTitle>
          <DialogDescription>
            {hasPin
              ? 'Este aparelho já tem PIN. Altere ou remova quando quiser.'
              : 'Crie um PIN para abrir o app sem internet neste aparelho.'}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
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
              placeholder="4 a 6 dígitos"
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

          <DialogFooter className="gap-2 sm:justify-between">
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
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
