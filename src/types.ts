export interface Category {
  id: string
  name: string
  color: string
}

export interface CustomField {
  id: string
  label: string
  value: string
  secret: boolean
}

export interface VaultEntry {
  id: string
  name: string
  username: string
  password: string
  url: string
  notes: string
  categoryId: string | null
  customFields: CustomField[]
  createdAt: number
  updatedAt: number
}

export interface VaultConfig {
  autolockMinutes: number
  lockOnBlur: boolean
  passkeyEnabled: boolean
  passkeyCredentialId: string | null
  kdfProfile: KdfProfileName
  createdAt: number
  updatedAt: number
}

export type KdfProfileName = 'standard' | 'high' | 'paranoid'

export interface KdfProfile {
  name: KdfProfileName
  label: string
  description: string
  t: number
  m: number
  p: number
}

export interface VaultData {
  version: 1
  categories: Category[]
  entries: VaultEntry[]
  notes: VaultEntry[]
  config: VaultConfig
}

export type ItemKind = 'password' | 'note'

export interface BlobEnvelope {
  v: 1
  auth: {
    passkeyEnabled: boolean
  }
  kdf: {
    profile: KdfProfileName
    t: number
    m: number
    p: number
    salt: string
  }
  hkdfSalt: string
  check: { nonce: string; ct: string }
  data: { nonce: string; ct: string }
}
