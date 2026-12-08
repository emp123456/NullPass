export interface ServerInfo {
  name: string
  version: string
  vaultPath: string
  local: boolean
}

export interface PickedFile {
  name: string
  text: string
}

export interface AuthState {
  failures: number
  lockedUntil: number
}

export interface NativeBridge {
  isNative: true
  platform: string
  minimize: () => Promise<void>
  toggleMaximize: () => Promise<void>
  close: () => Promise<void>
  isMaximized: () => Promise<boolean>
  onMaximizeChange: (cb: (maximized: boolean) => void) => () => void
  vaultLoad: () => Promise<string | null>
  vaultSave: (content: string) => Promise<void>
  vaultWipe: () => Promise<void>
  info: () => Promise<ServerInfo>
  pickAndReadText: (accept: string) => Promise<PickedFile | null>
  clipboardCopy: (text: string) => Promise<boolean>
  clipboardClear: () => Promise<void>
  authState: () => Promise<AuthState | null>
  authSetState: (state: AuthState) => Promise<void>
  authReset: () => Promise<void>
  onLock: (cb: () => void) => () => void
}

export function getNativeBridge(): NativeBridge | null {
  const bridge = (window as unknown as { nullpassNative?: NativeBridge }).nullpassNative
  return bridge?.isNative ? bridge : null
}