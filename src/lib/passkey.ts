function bufToB64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf)
  let bin = ''
  for (const b of bytes) bin += String.fromCharCode(b)
  return btoa(bin)
}

export function webAuthnSupported(): boolean {
  return typeof navigator !== 'undefined' && !!navigator.credentials && typeof PublicKeyCredential !== 'undefined'
}

export async function registerPasskey(): Promise<{ credentialId: string }> {
  if (!webAuthnSupported()) throw new Error('WebAuthn não suportado neste navegador/plataforma.')
  const challenge = crypto.getRandomValues(new Uint8Array(32))
  const options: PublicKeyCredentialCreationOptions = {
    challenge: challenge as unknown as BufferSource,
    rp: { id: window.location.hostname, name: 'NullPass' },
    user: {
      id: crypto.getRandomValues(new Uint8Array(16)) as unknown as BufferSource,
      name: 'nullpass-local',
      displayName: 'NullPass Local',
    },
    pubKeyCredParams: [
      { type: 'public-key', alg: -7 },
      { type: 'public-key', alg: -257 },
    ],
    authenticatorSelection: {
      authenticatorAttachment: 'platform',
      residentKey: 'preferred',
      userVerification: 'preferred',
    },
    timeout: 60000,
    attestation: 'none',
  }
  const cred = (await navigator.credentials.create({ publicKey: options })) as PublicKeyCredential
  if (!cred) throw new Error('Registro de chave cancelado.')
  return { credentialId: bufToB64(cred.rawId) }
}

export async function verifyPasskey(): Promise<void> {
  if (!webAuthnSupported()) throw new Error('WebAuthn não suportado neste navegador/plataforma.')
  const challenge = crypto.getRandomValues(new Uint8Array(32))
  const options: PublicKeyCredentialRequestOptions = {
    challenge: challenge as unknown as BufferSource,
    rpId: window.location.hostname,
    timeout: 60000,
    userVerification: 'preferred',
  }
  const cred = (await navigator.credentials.get({ publicKey: options })) as PublicKeyCredential | null
  if (!cred) throw new Error('Verificação biométrica cancelada.')
}
