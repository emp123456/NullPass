import type { AuthState } from './native'
import { getNativeBridge } from './native'

// Política de limitação de tentativas no login mestre (anti força bruta):
// - Backoff exponencial após cada falha (2s, 4s, 8s…, teto 60s);
// - Após MAX_ATTEMPTS falhas consecutivas, lockout total de LOCKOUT_MS.
export const MAX_ATTEMPTS = 5
export const LOCKOUT_MS = 5 * 60 * 1000
const MAX_BACKOFF_MS = 60_000

export { type AuthState }

export function backoffMs(failures: number): number {
  return Math.min(Math.pow(2, failures) * 1000, MAX_BACKOFF_MS)
}

/// Próximo estado após uma falha de senha, normalizando lockouts expirados.
export function nextStateAfterFailure(state: AuthState | null, now = Date.now()): AuthState {
  let failures = state?.failures ?? 0
  if (state && state.lockedUntil <= now) failures = 0 // backoff anterior já expirou
  failures += 1
  if (failures >= MAX_ATTEMPTS) {
    return { failures: 0, lockedUntil: now + LOCKOUT_MS }
  }
  return { failures, lockedUntil: now + backoffMs(failures) }
}

/// Milissegundos restantes de bloqueio (0 = pode tentar).
export function remainingBlockMs(state: AuthState | null, now = Date.now()): number {
  if (!state) return 0
  return Math.max(0, state.lockedUntil - now)
}

export function formatBlock(ms: number): string {
  const s = Math.ceil(ms / 1000)
  return s >= 60 ? `${Math.ceil(s / 60)} min` : `${s}s`
}

export async function loadAuthState(): Promise<AuthState | null> {
  const native = getNativeBridge()
  if (!native) return null
  return native.authState()
}

export async function recordFailure(): Promise<AuthState> {
  const native = getNativeBridge()
  const next = nextStateAfterFailure(await loadAuthState())
  if (native) await native.authSetState(next)
  return next
}

export async function resetAuth(): Promise<void> {
  const native = getNativeBridge()
  if (native) await native.authReset()
}
