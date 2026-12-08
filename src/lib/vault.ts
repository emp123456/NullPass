import type { BlobEnvelope, Category, KdfProfileName, VaultConfig, VaultData, VaultEntry } from '../types'
import { KDF_PROFILES, aesDecrypt, aesEncrypt, bytesToB64, b64ToBytes, jsonToB64, deriveKeys, uuid, zeroize } from './crypto'

const CHECK_MAGIC = 'NULLPASS//CHECK'

export interface SessionKeys {
  encKey: CryptoKey
  verKey: CryptoKey
}

class KeyStore {
  private keys: SessionKeys | null = null

  set(keys: SessionKeys): void {
    this.keys = keys
  }

  get(): SessionKeys | null {
    return this.keys
  }

  clear(): void {
    if (this.keys) {
      this.keys.encKey = null as unknown as CryptoKey
      this.keys.verKey = null as unknown as CryptoKey
    }
    this.keys = null
  }
}

export const keyStore = new KeyStore()

export function createVaultData(kdfProfile: KdfProfileName): VaultData {
  const now = Date.now()
  const defaultCategories: Category[] = [
    { id: uuid(), name: 'Pessoal', color: '#a78bfa' },
    { id: uuid(), name: 'Trabalho', color: '#60a5fa' },
    { id: uuid(), name: 'Finanças', color: '#34d399' },
    { id: uuid(), name: 'Social', color: '#f472b6' },
  ]
  const config: VaultConfig = {
    autolockMinutes: 5,
    lockOnBlur: false,
    passkeyEnabled: false,
    passkeyCredentialId: null,
    kdfProfile,
    createdAt: now,
    updatedAt: now,
  }
  return { version: 1, categories: defaultCategories, entries: [], notes: [], config }
}

export function emptyVault(): VaultData {
  return createVaultData('standard')
}

export async function encryptVault(
  vault: VaultData,
  password: string,
  profile: KdfProfileName,
  onProgress?: (progress: number) => void,
  preDerived?: SessionKeys,
): Promise<{ envelope: BlobEnvelope; keys: SessionKeys }> {
  const params = KDF_PROFILES[profile]
  const salt = crypto.getRandomValues(new Uint8Array(16))
  const hkdfSalt = crypto.getRandomValues(new Uint8Array(32))
  const keys = preDerived ?? (await deriveKeys(password, salt, hkdfSalt, profile, onProgress))
  const checkJson = jsonToB64({ magic: CHECK_MAGIC, version: 1 })
  const check = await aesEncrypt(keys.verKey, b64ToBytes(checkJson))
  const dataPlain = b64ToBytes(jsonToB64(vault))
  const data = await aesEncrypt(keys.encKey, dataPlain)
  zeroize(dataPlain)
  const envelope: BlobEnvelope = {
    v: 1,
    auth: { passkeyEnabled: vault.config.passkeyEnabled },
    kdf: { profile, t: params.t, m: params.m, p: params.p, salt: bytesToB64(salt) },
    hkdfSalt: bytesToB64(hkdfSalt),
    check,
    data,
  }
  return { envelope, keys }
}

export async function decryptVault(
  envelope: BlobEnvelope,
  password: string,
  onProgress?: (progress: number) => void,
): Promise<{ vault: VaultData; keys: SessionKeys }> {
  const salt = b64ToBytes(envelope.kdf.salt)
  const hkdfSalt = b64ToBytes(envelope.hkdfSalt)
  const keys = await deriveKeys(password, salt, hkdfSalt, envelope.kdf.profile, onProgress)
  try {
    const checkPlain = await aesDecrypt(keys.verKey, envelope.check.nonce, envelope.check.ct)
    const check = JSON.parse(new TextDecoder().decode(checkPlain)) as { magic: string }
    zeroize(checkPlain)
    if (check.magic !== CHECK_MAGIC) throw new Error('incorreto')
    const dataPlain = await aesDecrypt(keys.encKey, envelope.data.nonce, envelope.data.ct)
    const vault = JSON.parse(new TextDecoder().decode(dataPlain)) as VaultData
    zeroize(dataPlain)
    if (vault.version !== 1) throw new Error('Versão do cofre não suportada.')
    return { vault, keys }
  } catch (err) {
    if (err instanceof Error && err.message === 'Versão do cofre não suportada.') throw err
    throw new Error('Senha mestre incorreta ou cofre corrompido.')
  }
}

export async function changeMasterPassword(
  oldPassword: string,
  newPassword: string,
  envelope: BlobEnvelope,
  targetProfile: KdfProfileName,
  onProgress?: (progress: number) => void,
): Promise<BlobEnvelope> {
  const salt = b64ToBytes(envelope.kdf.salt)
  const hkdfSalt = b64ToBytes(envelope.hkdfSalt)
  const oldKeys = await deriveKeys(oldPassword, salt, hkdfSalt, envelope.kdf.profile, onProgress)
  try {
    const checkPlain = await aesDecrypt(oldKeys.verKey, envelope.check.nonce, envelope.check.ct)
    const check = JSON.parse(new TextDecoder().decode(checkPlain)) as { magic: string }
    zeroize(checkPlain)
    if (check.magic !== CHECK_MAGIC) throw new Error('incorreto')
  } catch {
    throw new Error('Senha mestre atual incorreta.')
  }
  const dataPlain = await aesDecrypt(oldKeys.encKey, envelope.data.nonce, envelope.data.ct)
  const fresh = JSON.parse(new TextDecoder().decode(dataPlain)) as VaultData
  zeroize(dataPlain)
  fresh.config.updatedAt = Date.now()
  fresh.config.kdfProfile = targetProfile
  return (await encryptVault(fresh, newPassword, targetProfile, onProgress)).envelope
}

export async function deriveSessionKeysForEnvelope(envelope: BlobEnvelope, password: string): Promise<SessionKeys> {
  const salt = b64ToBytes(envelope.kdf.salt)
  const hkdfSalt = b64ToBytes(envelope.hkdfSalt)
  return deriveKeys(password, salt, hkdfSalt, envelope.kdf.profile)
}

export function newEntry(): VaultEntry {
  const now = Date.now()
  return {
    id: uuid(),
    name: '',
    username: '',
    password: '',
    url: '',
    notes: '',
    categoryId: null,
    customFields: [],
    createdAt: now,
    updatedAt: now,
  }
}

export function newCategory(name: string, color: string): Category {
  return { id: uuid(), name, color }
}

export async function createBackupEnvelope(
  vault: VaultData,
  backupPassword: string,
  profile: KdfProfileName,
  onProgress?: (progress: number) => void,
): Promise<BlobEnvelope> {
  const copy: VaultData = JSON.parse(JSON.stringify(vault)) as VaultData
  copy.config = { ...copy.config, updatedAt: Date.now() }
  return (await encryptVault(copy, backupPassword, profile, onProgress)).envelope
}

export function isBackupPasswordStrong(pw: string): boolean {
  return pw.length >= 8
}
