/**
 * PIN de desbloqueio offline — 100% no aparelho.
 *
 * Regras do produto (v0.0.73):
 * - O PIN nunca sai do aparelho e não substitui a senha: ele destrava a sessão
 *   já validada pelo servidor, não cria sessão nova.
 * - Guardamos somente um hash SHA-256 do PIN + salt aleatório, no localStorage.
 * - 5 tentativas erradas bloqueiam a tela até o próximo login com internet.
 * - Sem conexão por mais de 7 dias, o PIN expira: volta a exigir login com internet.
 * - O PIN é criado/trocado só em "Meu perfil", pelos perfis Técnico e Parceiro.
 * - Biometria (WebAuthn platform authenticator) é opcional; o PIN fica de reserva.
 */

import pb from '@/lib/pocketbase/client'
import { LEGACY_LOCKED_SESSION_KEY } from './authService'

export const PIN_STORAGE_KEY = 'condutiva-fsm-pin'
export const PIN_MIN_LENGTH = 6
export const PIN_MAX_LENGTH = 6
export const PIN_MAX_ATTEMPTS = 5

/** Validade do PIN sem conexão: até 7 dias desde a última validação online. */
export const PIN_OFFLINE_VALIDITY_DAYS = 7

/**
 * PIN POR USUÁRIO: cada usuário tem sua própria chave no aparelho
 * (`condutiva-fsm-pin:<userId>`) e um ponteiro (`condutiva-fsm-pin-owner`)
 * diz qual PIN está ativo. Trocar de usuário nunca reusa o PIN do outro.
 */
export const PIN_OWNER_KEY = 'condutiva-fsm-pin-owner'

interface StoredPin {
  salt: string
  hash: string
  /** ID do usuário dono deste PIN (chave por usuário no aparelho). */
  userId?: string
  /** ID da credencial WebAuthn, quando a biometria foi registrada. */
  webauthnCredentialId?: string
  createdAt: string
  /** Última validação bem-sucedida com internet (renova o prazo de 7 dias). */
  lastVerifiedAt?: string
}

interface StoredAttempts {
  count: number
}

function canUseStorage(): boolean {
  try {
    return typeof window !== 'undefined' && Boolean(window.localStorage)
  } catch {
    return false
  }
}

/** Chave do PIN de um usuário específico no aparelho. */
function pinKeyFor(userId: string): string {
  return `${PIN_STORAGE_KEY}:${userId}`
}

/** Usuário da sessão atual do aparelho (a sessão do authStore, aberta). */
function sessionUserId(): string | null {
  const fromAuth = pb.authStore.record?.id
  if (typeof fromAuth === 'string' && fromAuth) return fromAuth
  return persistedUserId()
}

/** Chave do papel guardado para abrir offline (mesma de authService.ts). */
const PERSISTED_PROFILE_KEY = 'condutiva-fsm-auth-profile'

/** Usuário dono do papel guardado no aparelho (sessão restaurável offline). */
function persistedUserId(): string | null {
  if (!canUseStorage()) return null
  try {
    const raw = window.localStorage.getItem(PERSISTED_PROFILE_KEY)
    if (!raw) return null
    const value = JSON.parse(raw) as { userId?: unknown } | null
    const id = value?.userId
    return typeof id === 'string' && id ? id : null
  } catch {
    return null
  }
}

/**
 * Usuário cujo PIN está ativo neste aparelho. Sem ponteiro gravado, o dono é
 * o usuário da sessão atual, desde que ele tenha PIN no aparelho.
 */
function readOwner(): string | null {
  if (!canUseStorage()) return null
  try {
    // Sessão restaurável com PIN próprio sempre vence o ponteiro (que pode estar
    // apontando para outro usuário ou vazio).
    const session = sessionUserId()
    if (session && window.localStorage.getItem(pinKeyFor(session))) return session
    const pointer = window.localStorage.getItem(PIN_OWNER_KEY)
    if (pointer && window.localStorage.getItem(pinKeyFor(pointer))) return pointer
    // Ponteiro vazio (ex.: troca de usuário / login demo): se só existe um PIN
    // no aparelho, ele é o dono ativo.
    const users = storedPinUserIds()
    return users.length === 1 ? users[0] : pointer
  } catch {
    return null
  }
}

/**
 * Varredura das chaves `condutiva-fsm-pin:<userId>` no aparelho: IDs dos
 * usuários que têm PIN guardado. Não depende do ponteiro.
 */
function storedPinUserIds(): string[] {
  if (!canUseStorage()) return []
  const ids: string[] = []
  const prefix = `${PIN_STORAGE_KEY}:`
  for (let i = 0; i < window.localStorage.length; i += 1) {
    const key = window.localStorage.key(i)
    if (!key || !key.startsWith(prefix) || key.endsWith('-attempts')) continue
    const id = key.slice(prefix.length)
    if (id) ids.push(id)
  }
  return ids
}

function writeOwner(userId: string | null): void {
  if (!canUseStorage()) return
  try {
    if (userId) window.localStorage.setItem(PIN_OWNER_KEY, userId)
    else window.localStorage.removeItem(PIN_OWNER_KEY)
  } catch {
    // Sem armazenamento local: o ponteiro simplesmente não fica salvo.
  }
}

function readStoredPin(userId?: string): StoredPin | null {
  if (!canUseStorage()) return null
  const owner = userId ?? readOwner()
  if (!owner) return null
  try {
    const raw = window.localStorage.getItem(pinKeyFor(owner))
    if (!raw) return null
    const value = JSON.parse(raw) as Partial<StoredPin> | null
    if (!value || typeof value.salt !== 'string' || typeof value.hash !== 'string') return null
    return value as StoredPin
  } catch {
    return null
  }
}

function writeStoredPin(pin: StoredPin | null, userId?: string): void {
  if (!canUseStorage()) return
  const owner = userId ?? readOwner()
  if (!owner) return
  try {
    if (pin) window.localStorage.setItem(pinKeyFor(owner), JSON.stringify(pin))
    else window.localStorage.removeItem(pinKeyFor(owner))
  } catch {
    // Sem armazenamento local: o PIN simplesmente não fica salvo.
  }
}

function readAttempts(userId?: string): StoredAttempts {
  if (!canUseStorage()) return { count: 0 }
  const owner = userId ?? readOwner()
  if (!owner) return { count: 0 }
  try {
    const raw = window.localStorage.getItem(`${pinKeyFor(owner)}-attempts`)
    const count = raw ? Number.parseInt(raw, 10) : 0
    return { count: Number.isFinite(count) && count > 0 ? count : 0 }
  } catch {
    return { count: 0 }
  }
}

function writeAttempts(count: number, userId?: string): void {
  if (!canUseStorage()) return
  const owner = userId ?? readOwner()
  if (!owner) return
  try {
    const key = `${pinKeyFor(owner)}-attempts`
    if (count > 0) window.localStorage.setItem(key, String(count))
    else window.localStorage.removeItem(key)
  } catch {
    // Sem armazenamento local.
  }
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
}

/** Hash SHA-256 de salt+pin no próprio aparelho (não texto puro). */
async function hashPin(salt: string, pin: string): Promise<string> {
  const data = new TextEncoder().encode(`${salt}:${pin}`)
  const digest = await crypto.subtle.digest('SHA-256', data)
  return toHex(digest)
}

function randomSalt(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return toHex(bytes.buffer)
}

/** PIN é exatamente 6 dígitos. */
export function isValidPinFormat(pin: string): boolean {
  return new RegExp(`^\\d{${PIN_MIN_LENGTH}}$`).test(pin)
}

/**
 * Resolve o dono do PIN: o userId passado, ou o ponteiro do aparelho.
 * Criar/verificar PIN sem dono conhecido é erro — nunca um PIN anônimo.
 */
function requireOwner(userId?: string): string {
  const owner = userId ?? readOwner()
  if (!owner) throw new Error('Sessão do usuário não encontrada para vincular o PIN.')
  return owner
}

/**
 * Já existe PIN para a sessão guardada/aberta neste aparelho. Não depende do
 * ponteiro: o PIN do usuário da sessão é o que destrava essa sessão.
 */
export function pinExists(): boolean {
  const session = sessionUserId()
  if (session) return pinExistsFor(session)
  // Sessão guardada sem usuário identificável: vale qualquer PIN do aparelho
  // (varredura das chaves condutiva-fsm-pin:*), nunca o ponteiro sozinho.
  return storedPinUserIds().length > 0
}

/** Este usuário específico já tem PIN no aparelho. */
export function pinExistsFor(userId: string): boolean {
  return readStoredPin(userId) !== null
}

/**
 * Dono do PIN no aparelho. Sem userId, usa o ponteiro `PIN_OWNER_KEY`;
 * com userId, troca o ponteiro ANTES de gravar/ler (troca de usuário:
 * o PIN do anterior fica guardado na própria chave, não se mistura).
 */
export async function setPin(pin: string, userId?: string): Promise<void> {
  if (!isValidPinFormat(pin)) throw new Error('O PIN deve ter exatamente 6 dígitos.')
  const owner = requireOwner(userId)
  const salt = randomSalt()
  writeOwner(owner)
  const now = new Date().toISOString()
  writeStoredPin(
    {
      salt,
      hash: await hashPin(salt, pin),
      userId: owner,
      createdAt: now,
      lastVerifiedAt: now,
    },
    owner,
  )
  writeAttempts(0, owner)
}

/** Confere o PIN e devolve o resultado — sem revelar o hash. */
export async function verifyPin(pin: string, userId?: string): Promise<boolean> {
  const owner = requireOwner(userId)
  const stored = readStoredPin(owner)
  if (!stored) return false
  const hash = await hashPin(stored.salt, pin)
  if (hash !== stored.hash) return false
  writeAttempts(0, owner)
  return true
}

/** Quantas tentativas erradas já foram feitas desde o último acerto. */
export function pinAttempts(userId?: string): number {
  return readAttempts(userId).count
}

/** Registradas após erros; zera com acerto ou criação de PIN. */
export function registerPinFailure(userId?: string): number {
  const owner = requireOwner(userId)
  const next = readAttempts(owner).count + 1
  writeAttempts(next, owner)
  return next
}

/** Zera o contador (reconexão bem-sucedida, PIN criado, login novo). */
export function resetPinAttempts(userId?: string): void {
  writeAttempts(0, userId)
}

/** 5 erros = bloqueio da tela até a reconexão. */
export function pinLocked(userId?: string): boolean {
  return readAttempts(userId).count >= PIN_MAX_ATTEMPTS
}

/**
 * Usuário da sessão atual do aparelho (aberta, travada ou guardada), para
 * quem precisa agir sobre o PIN dela ANTES de a sessão ser apagada.
 */
export function currentSessionUserId(): string | null {
  return sessionUserId()
}

/**
 * Apaga PIN, biometria e contador de um usuário. Sem userId, usa a sessão
 * atual — nunca o "único PIN do aparelho", para não apagar o PIN de outro
 * usuário quando quem sai não tem PIN.
 */
export function clearPin(userId?: string): void {
  const owner = userId ?? sessionUserId()
  if (!owner) return
  writeStoredPin(null, owner)
  writeAttempts(0, owner)
  if (canUseStorage() && window.localStorage.getItem(PIN_OWNER_KEY) === owner) {
    writeOwner(null)
  }
}

/**
 * Limpeza da chave antiga da sessão travada pelo "Sair" (lockSession, removido
 * na regra única de sessão): quem tinha o app travado volta ao login
 * normalmente com internet — a chave órfã nunca trava nada.
 * Idempotente, chamada no boot (ProfileProvider).
 */
export function clearLegacyLockedSession(): void {
  if (!canUseStorage()) return
  try {
    window.localStorage.removeItem(LEGACY_LOCKED_SESSION_KEY)
  } catch {
    // Sem armazenamento local.
  }
}

/** Id do usuário dono do PIN ativo (ou null quando não há). */
export function activePinUserId(): string | null {
  return readOwner()
}

/**
 * Apaga TODOS os PINs guardados no aparelho (PINs, tentativas e ponteiro).
 * Usado na redefinição de senha: trocar a senha apaga o PIN do aparelho.
 * Nunca toca em IndexedDB — a fila offline de sincronização não é afetada.
 */
export function clearAllPins(): void {
  if (!canUseStorage()) return
  try {
    const prefix = `${PIN_STORAGE_KEY}:`
    const keys: string[] = []
    for (let i = 0; i < window.localStorage.length; i += 1) {
      const key = window.localStorage.key(i)
      if (key && key.startsWith(prefix)) keys.push(key)
    }
    for (const key of keys) window.localStorage.removeItem(key)
    writeOwner(null)
  } catch {
    // Sem armazenamento local: nada a limpar.
  }
}

/**
 * Aponta o PIN ativo para o usuário recém-logado. Se ele já tiver PIN no
 * aparelho, o ponteiro vai para ele; se não tiver, o ponteiro sai (o PIN do
 * usuário anterior continua guardado na própria chave, sem ser reutilizado).
 * Chamar após todo login com e-mail/senha.
 */
export function activatePinOwner(userId?: string | null): void {
  if (!userId || !readStoredPin(userId)) {
    writeOwner(null)
    return
  }
  writeOwner(userId)
}

// ---------------------------------------------------------------------------
// PRAZO OFFLINE DE 7 DIAS: o PIN destrava a sessão guardada só dentro deste
// prazo, contado da última validação bem-sucedida com internet (login normal
// ou reconexão do portão de PIN). Criar/trocar o PIN também inicia o prazo.
// ---------------------------------------------------------------------------

/** Renova o prazo offline de 7 dias (chamar a cada validação com internet). */
export function renewPinValidity(userId?: string): void {
  const owner = userId ?? sessionUserId() ?? readOwner()
  if (!owner) return
  const stored = readStoredPin(owner)
  if (!stored) return
  writeStoredPin({ ...stored, lastVerifiedAt: new Date().toISOString() }, owner)
}

/** Base do prazo: última validação online; PINs antigos usam a criação. */
function pinValidityBase(stored: StoredPin): number {
  const ms = Date.parse(stored.lastVerifiedAt ?? stored.createdAt)
  return Number.isFinite(ms) ? ms : 0
}

function pinValidityExpired(stored: StoredPin): boolean {
  const base = pinValidityBase(stored)
  if (base <= 0) return true
  return Date.now() - base > PIN_OFFLINE_VALIDITY_DAYS * 24 * 60 * 60 * 1000
}

/**
 * O PIN pode destravar offline agora? Existe, não está bloqueado por 5 erros
 * e está dentro do prazo de 7 dias da última conexão.
 */
export function pinUsableOffline(userId?: string): boolean {
  const owner = userId ?? sessionUserId() ?? readOwner()
  if (!owner) return false
  const stored = readStoredPin(owner)
  if (!stored) return false
  if (pinLocked(owner)) return false
  return !pinValidityExpired(stored)
}

/**
 * Por que o PIN existente NÃO destrava offline (null = pode destravar ou não
 * há PIN): 'expirado' passou dos 7 dias sem conexão; 'bloqueado' errou 5 vezes.
 */
export function pinOfflineBlockReason(userId?: string): 'expirado' | 'bloqueado' | null {
  const owner = userId ?? sessionUserId() ?? readOwner()
  if (!owner) return null
  const stored = readStoredPin(owner)
  if (!stored) return null
  if (pinLocked(owner)) return 'bloqueado'
  return pinValidityExpired(stored) ? 'expirado' : null
}

// ---------------------------------------------------------------------------
// Biometria (WebAuthn Platform Authenticator) — opcional e degradável.
// A biometria NÃO guarda segredo: só prova localmente que é o dono do aparelho.
// O PIN continua válido como reserva em qualquer aparelho.
// ---------------------------------------------------------------------------

type BiometrySupport = 'unavailable' | 'available' | 'registered'

/** Detecta se o aparelho oferece desbloqueio biométrico (impressão/face). */
export async function biometrySupport(): Promise<BiometrySupport> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) return 'unavailable'
  try {
    if (readStoredPin()?.webauthnCredentialId) return 'registered'
    const platformAvailable =
      await window.PublicKeyCredential.isUserVerifyingPlatformAuthenticatorAvailable()
    return platformAvailable ? 'available' : 'unavailable'
  } catch {
    return 'unavailable'
  }
}

/** Registra a biometria do aparelho (associada ao PIN como reserva). */
export async function registerBiometry(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) return false
  const stored = readStoredPin()
  if (!stored) return false
  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32))
    const userId = new TextEncoder().encode('condutiva-fsm-unlock')
    const credential = await navigator.credentials.create({
      publicKey: {
        challenge,
        rp: { name: 'Condutiva FSM' },
        user: { id: userId, name: 'desbloqueio', displayName: 'Desbloqueio do app' },
        pubKeyCredParams: [{ type: 'public-key', alg: -7 }],
        authenticatorSelection: {
          authenticatorAttachment: 'platform',
          userVerification: 'required',
          residentKey: 'preferred',
        },
        timeout: 60000,
        attestation: 'none',
      },
    } as CredentialCreationOptions)
    if (!credential) return false
    writeStoredPin({ ...stored, webauthnCredentialId: credential.id })
    return true
  } catch {
    // Usuário cancelou ou o aparelho recusou: segue só com PIN.
    return false
  }
}

/** Prova local via biometria (o desafio é assinado pelo autenticador do aparelho). */
export async function verifyBiometry(): Promise<boolean> {
  if (typeof window === 'undefined' || !window.PublicKeyCredential) return false
  const stored = readStoredPin()
  if (!stored?.webauthnCredentialId) return false
  try {
    const challenge = crypto.getRandomValues(new Uint8Array(32))
    const assertion = await navigator.credentials.get({
      publicKey: {
        challenge,
        userVerification: 'required',
        allowCredentials: [
          { type: 'public-key', id: base64UrlToBytes(stored.webauthnCredentialId) },
        ],
        timeout: 60000,
      },
    } as CredentialRequestOptions)
    return Boolean(assertion)
  } catch {
    return false
  }
}

function base64UrlToBytes(value: string): Uint8Array {
  const base64 = value.replace(/-/g, '+').replace(/_/g, '/')
  const padded = base64 + '='.repeat((4 - (base64.length % 4)) % 4)
  const binary = window.atob(padded)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i)
  return bytes
}
