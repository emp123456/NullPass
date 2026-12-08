import { argon2idAsync } from '@noble/hashes/argon2'
import { hkdf } from '@noble/hashes/hkdf'
import { sha256 } from '@noble/hashes/sha2'
import type { KdfProfileName } from '../types'

export const KDF_PROFILES = {
  standard: { name: 'standard', label: 'Padrão', description: 'Rápido e seguro para uso diário', t: 2, m: 19456, p: 1 },
  high: { name: 'high', label: 'Alto', description: 'Recomendado para cofres sensíveis', t: 3, m: 65536, p: 2 },
  paranoid: { name: 'paranoid', label: 'Paranóico', description: 'Máxima resistência, mais lento', t: 4, m: 131072, p: 4 },
} as const

const enc = new TextEncoder()

export function bytesToB64(bytes: Uint8Array): string {
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}

export function b64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

export function jsonToB64(value: unknown): string {
  return bytesToB64(enc.encode(JSON.stringify(value)))
}

export function randomBytes(len: number): Uint8Array {
  const out = new Uint8Array(len)
  crypto.getRandomValues(out)
  return out
}

export function zeroize(...buffers: Array<Uint8Array | null | undefined>): void {
  for (const buf of buffers) {
    if (!buf) continue
    buf.fill(0)
  }
}

export interface DerivedKeys {
  encKey: CryptoKey
  verKey: CryptoKey
}

async function importAesGcm(keyBytes: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey('raw', toBufferSource(keyBytes), { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
}

export async function deriveKeys(
  password: string,
  salt: Uint8Array,
  hkdfSalt: Uint8Array,
  profile: KdfProfileName,
  onProgress?: (progress: number) => void,
): Promise<DerivedKeys> {
  const params = KDF_PROFILES[profile]
  const passwordBytes = enc.encode(password)
  const masterKey = await argon2idAsync(passwordBytes, salt, {
    t: params.t,
    m: params.m,
    p: params.p,
    dkLen: 32,
    asyncTick: 1,
    onProgress,
  })
  zeroize(passwordBytes)
  const encKey = await importAesGcm(hkdf(sha256, masterKey, hkdfSalt, enc.encode('nullpass-aes'), 32))
  const verKey = await importAesGcm(hkdf(sha256, masterKey, hkdfSalt, enc.encode('nullpass-mac'), 32))
  zeroize(masterKey)
  return { encKey, verKey }
}

function toBufferSource(data: Uint8Array): BufferSource {
  return data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength) as ArrayBuffer
}

export async function aesEncrypt(key: CryptoKey, plaintext: Uint8Array): Promise<{ nonce: string; ct: string }> {
  const nonce = randomBytes(12)
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: toBufferSource(nonce) }, key, toBufferSource(plaintext))
  return { nonce: bytesToB64(nonce), ct: bytesToB64(new Uint8Array(ct)) }
}

export async function aesDecrypt(key: CryptoKey, nonceB64: string, ctB64: string): Promise<Uint8Array> {
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: toBufferSource(b64ToBytes(nonceB64)) }, key, toBufferSource(b64ToBytes(ctB64)))
  return new Uint8Array(plain)
}

export function uuid(): string {
  const b = randomBytes(16)
  b[6] = (b[6] & 0x0f) | 0x40
  b[8] = (b[8] & 0x3f) | 0x80
  return Array.from(b)
    .map((x, i) => (i === 4 || i === 6 || i === 8 || i === 10 ? '-' : '') + x.toString(16).padStart(2, '0'))
    .join('')
}
