import { useEffect, useState } from 'react'
import { Check, Fingerprint, Loader2 } from 'lucide-react'

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  PIN_MAX_LENGTH,
  PIN_MIN_LENGTH,
  biometrySupport,
  isValidPinFormat,
  registerBiometry,
  setPin,
} from '@/services/pinService'
import pb from '@/lib/pocketbase/client'

/**
 * Oferta de criação de PIN no primeiro login com sinal (uma vez, com "agora não").
 * Biometria é opcional: quando o aparelho permite, é oferecida como conveniência;
 * o PIN fica como reserva em qualquer caso.
 */

const PIN_OFFERED_KEY = 'condutiva-fsm-pin-offered'

interface PinSetupDialogProps {
  /** Quando muda para true (login novo com sinal), a oferta aparece uma vez. */
  offer: boolean
  /** Fecha a oferta (o pai controla o estado global do sinal). */
  onDismiss: () => void
}

export function PinSetupDialog({ offer, onDismiss }: PinSetupDialogProps) {
  const [pin, setPinValue] = useState('')
  const [confirm, setConfirmValue] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(false)
  const [biometryState, setBiometryState] = useState<'unavailable' | 'available'>('unavailable')
  const [wantBiometry, setWantBiometry] = useState(false)

  useEffect(() => {
    if (!offer) return
    // Já oferecemos nesta aba (evita repetir em remount); em sessão nova oferece de novo.
    if (window.sessionStorage.getItem(PIN_OFFERED_KEY)) {
      onDismiss()
      return
    }
    window.sessionStorage.setItem(PIN_OFFERED_KEY, '1')
  }, [offer, onDismiss])

  useEffect(() => {
    let active = true
    biometrySupport().then((support) => {
      if (active) setBiometryState(support === 'registered' ? 'available' : support)
    })
    return () => {
      active = false
    }
  }, [])

  function close() {
    onDismiss()
  }

  async function handleCreate() {
    setError('')
    if (!isValidPinFormat(pin)) {
      setError(`O PIN deve ter de ${PIN_MIN_LENGTH} a ${PIN_MAX_LENGTH} dígitos.`)
      return
    }
    if (pin !== confirm) {
      setError('Os PINs digitados são diferentes. Confirme o mesmo PIN nas duas caixas.')
      return
    }
    setBusy(true)
    try {
      await setPin(pin, pb.authStore.record?.id)
      if (wantBiometry) await registerBiometry()
      setDone(true)
      setPinValue('')
      setConfirmValue('')
      window.setTimeout(() => close(), 1400)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível criar o PIN.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog
      open={offer}
      onOpenChange={(next) => {
        if (!next) close()
      }}
    >
      <DialogContent className="max-w-sm" aria-describedby={undefined}>
        <DialogHeader>
          <DialogTitle>Criar PIN para usar offline</DialogTitle>
          <DialogDescription>
            Nos dias sem internet, o app abre com este PIN em vez da senha. Ele fica guardado só
            neste aparelho e nunca substitui sua senha.
          </DialogDescription>
        </DialogHeader>

        {done ? (
          <div className="flex flex-col items-center gap-2 py-6 text-center" role="status">
            <div className="flex size-12 items-center justify-center rounded-full bg-[#B9D232]/15">
              <Check className="size-6 text-[#4D7C0F]" aria-hidden="true" />
            </div>
            <p className="font-semibold text-[#111311]">PIN criado neste aparelho</p>
            <p className="text-sm text-[#6B6B6B]">
              Sem sinal, o app abre com ele. Se quiser, você pode trocar depois.
            </p>
          </div>
        ) : (
          <form
            noValidate
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault()
              void handleCreate()
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="pin-new">Novo PIN (4 a 6 dígitos)</Label>
              <Input
                id="pin-new"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={PIN_MAX_LENGTH}
                className="text-center text-lg tracking-[0.4em]"
                value={pin}
                onChange={(e) => {
                  setPinValue(e.target.value.replace(/\D/g, '').slice(0, PIN_MAX_LENGTH))
                  setError('')
                }}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="pin-confirm">Confirme o PIN</Label>
              <Input
                id="pin-confirm"
                type="password"
                inputMode="numeric"
                autoComplete="new-password"
                maxLength={PIN_MAX_LENGTH}
                className="text-center text-lg tracking-[0.4em]"
                value={confirm}
                onChange={(e) => {
                  setConfirmValue(e.target.value.replace(/\D/g, '').slice(0, PIN_MAX_LENGTH))
                  setError('')
                }}
                required
              />
            </div>

            {error ? (
              <p role="alert" className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                {error}
              </p>
            ) : null}

            {biometryState === 'available' ? (
              <label className="flex items-center gap-2 rounded-lg border border-[#DFE3D4] px-3 py-2 text-sm">
                <input
                  type="checkbox"
                  className="accent-[#4D7C0F]"
                  checked={wantBiometry}
                  onChange={(e) => setWantBiometry(e.target.checked)}
                />
                <span className="flex items-center gap-1.5 text-[#111311]">
                  <Fingerprint className="size-4" aria-hidden="true" />
                  Também usar digital/face do aparelho (PIN fica de reserva)
                </span>
              </label>
            ) : null}

            <DialogFooter className="gap-2 sm:gap-2">
              <Button type="button" variant="outline" onClick={close} disabled={busy}>
                Agora não
              </Button>
              <Button type="submit" disabled={busy} className="gap-2">
                {busy ? (
                  <>
                    <Loader2 className="size-4 animate-spin" aria-hidden="true" />
                    Criando…
                  </>
                ) : (
                  'Criar PIN'
                )}
              </Button>
            </DialogFooter>
          </form>
        )}
      </DialogContent>
    </Dialog>
  )
}
