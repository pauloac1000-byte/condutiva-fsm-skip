import type { RecordModel } from 'pocketbase'

import pb from '@/lib/pocketbase/client'
import { hasStoredSession, isDeviceOffline } from '@/services/authService'
import { pinExists } from '@/services/pinService'

/**
 * "Sair" como bloqueio do app (regra do produto):
 *
 * - Com PIN criado, o botão "Sair" NÃO apaga o PIN, a biometria nem a última
 *   sessão validada daquele usuário — ele trava o app. Sem sinal, reabrir
 *   mostra a tela "Destravar com PIN" em vez do e-mail/senha (que não
 *   funciona offline).
 * - Com internet, reabrir pede e-mail/senha normalmente: ao travar, a sessão
 *   PocketBase é removida do authStore e guardada à parte, só para o PIN
 *   destravar depois.
 * - O PIN só destrava a sessão já validada daquele mesmo usuário — nunca cria
 *   sessão nova. Trocar de usuário sempre exige e-mail/senha.
 * - 401 real do servidor segue apagando sessão, PIN e bloqueio.
 */

/** Cópia da sessão validada, usada apenas para destravar com PIN. */
const LOCK_STORAGE_KEY = 'condutiva-fsm-locked-session'

interface LockedSession {
  token: string
  record: RecordModel | null
  savedAt: string
}

function canUseStorage(): boolean {
  try {
    return typeof window !== 'undefined' && Boolean(window.localStorage)
  } catch {
    return false
  }
}

function readLockedSession(): LockedSession | null {
  if (!canUseStorage()) return null
  try {
    const raw = window.localStorage.getItem(LOCK_STORAGE_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<LockedSession> | null
    if (!value || typeof value.token !== 'string' || !value.token) return null
    return value as LockedSession
  } catch {
    return null
  }
}

/**
 * Trava o app preservando o PIN, a biometria e a última sessão validada.
 * A sessão PocketBase sai do authStore (com internet, o login volta a pedir
 * e-mail/senha), mas fica guardada aqui para o PIN destravar sem sinal.
 */
export function lockApp(): void {
  if (!hasStoredSession() || !canUseStorage()) return
  try {
    const value: LockedSession = {
      token: pb.authStore.token,
      record: pb.authStore.record ?? null,
      savedAt: new Date().toISOString(),
    }
    window.localStorage.setItem(LOCK_STORAGE_KEY, JSON.stringify(value))
  } catch {
    // Sem armazenamento local: o bloqueio simplesmente não fica salvo.
  }
  pb.authStore.clear()
}

/** O app foi travado pelo "Sair" e ainda não foi destravado? */
export function isAppLocked(): boolean {
  return readLockedSession() !== null
}

/** ID do usuário da sessão guardada para destravar (controle por usuário). */
export function lockedSessionUserId(): string | null {
  const value = readLockedSession()
  const id = value?.record?.id
  return typeof id === 'string' && id ? id : null
}

/**
 * Devolve a sessão guardada ao authStore (antes de restaurar o papel).
 * O PIN destrava a sessão já validada — ela nunca é criada de novo.
 */
export function restoreLockedSession(): boolean {
  const value = readLockedSession()
  if (!value) return false
  pb.authStore.save(value.token, value.record ?? ({} as RecordModel))
  return true
}

/** Destravou com PIN, entrou com e-mail/senha ou a sessão caiu por 401. */
export function clearLock(): void {
  if (!canUseStorage()) return
  try {
    window.localStorage.removeItem(LOCK_STORAGE_KEY)
  } catch {
    // Sem armazenamento local.
  }
}

/**
 * A tela "Destravar com PIN" pode aparecer sem passar pelo portão do contexto:
 * app travado pelo "Sair" sem sinal, ou abertura offline com sessão guardada
 * e PIN criado (fluxo anterior, mantido).
 */
export function shouldShowUnlockScreen(): boolean {
  if (!pinExists() || !isDeviceOffline()) return false
  return isAppLocked() || hasStoredSession()
}
