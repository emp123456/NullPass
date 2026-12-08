import { createContext, useContext } from 'react'
import type { BlobEnvelope, KdfProfileName, VaultData } from './types'

export type ToastKind = 'success' | 'error' | 'info'
export interface Toast {
  id: number
  message: string
  kind: ToastKind
}

export interface NullPassCtx {
  vault: VaultData
  envelope: BlobEnvelope | null
  dirty: boolean
  saving: boolean
  autolockRemaining: number
  lastSync: number | null
  update: (fn: (v: VaultData) => VaultData) => void
  persistNow: () => Promise<void>
  lock: () => Promise<void>
  changeMasterPassword: (oldPw: string, newPw: string, profile: KdfProfileName) => Promise<void>
  wipeVault: () => Promise<void>
  restoreBackup: (env: BlobEnvelope) => Promise<void>
  toast: (message: string, kind?: ToastKind) => void
  toasts: Toast[]
  dismissToast: (id: number) => void
}

export const NullPassContext = createContext<NullPassCtx | null>(null)

export function useNullPass(): NullPassCtx {
  const ctx = useContext(NullPassContext)
  if (!ctx) throw new Error('useNullPass deve ser usado dentro de <NullPassProvider>.')
  return ctx
}
