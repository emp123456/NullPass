import { getNativeBridge } from './native'

const CLEAR_DELAY_MS = 30000

// No navegador (modo web/dev) o navigator.clipboard exige janela focada, então a
// limpeza pode falhar ao colar em outro app — por isso o fallback só é usado fora
// da janela nativa. No desktop, a cópia e a limpeza rodam no processo principal.
let pending: { timer: ReturnType<typeof setTimeout>; text: string } | null = null

function scheduleClearFallback(text: string): void {
  if (pending) clearTimeout(pending.timer)
  pending = {
    text,
    timer: setTimeout(async () => {
      let preserved = false
      try {
        const current = await navigator.clipboard.readText()
        preserved = current !== text
      } catch {
        preserved = false
      }
      if (!preserved) {
        try {
          await navigator.clipboard.writeText('')
        } catch {
        }
      }
      pending = null
    }, CLEAR_DELAY_MS),
  }
}

export async function copySecret(text: string): Promise<boolean> {
  const native = getNativeBridge()
  if (native) {
    return native.clipboardCopy(text)
  }
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    return false
  }
  scheduleClearFallback(text)
  return true
}

export async function clearClipboardNow(): Promise<void> {
  const native = getNativeBridge()
  if (native) {
    await native.clipboardClear()
    return
  }
  if (pending) {
    clearTimeout(pending.timer)
    pending = null
  }
  try {
    await navigator.clipboard.writeText('')
  } catch {
  }
}

export const CLIPBOARD_CLEAR_SECONDS = CLEAR_DELAY_MS / 1000
