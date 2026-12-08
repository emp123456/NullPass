import type { BlobEnvelope } from '../types'
import { getNativeBridge } from './native'

function requireNative() {
  const native = getNativeBridge()
  if (!native) throw new Error('NullPass precisa da janela nativa para acessar o cofre.')
  return native
}

export async function loadBlob(): Promise<BlobEnvelope | null> {
  const native = requireNative()
  const raw = await native.vaultLoad()
  if (!raw) return null
  return JSON.parse(raw) as BlobEnvelope
}

export async function saveBlob(envelope: BlobEnvelope): Promise<void> {
  const native = requireNative()
  await native.vaultSave(JSON.stringify(envelope))
}

export async function wipeBlob(): Promise<void> {
  const native = requireNative()
  await native.vaultWipe()
}