import { useEffect, useState } from 'react'
import { Logo } from './Logo'
import { PasswordInput, StrengthBar } from './ui'
import { IconFingerprint, IconLock, IconShield } from './Icons'
import { KDF_PROFILES } from '../lib/crypto'
import { measureStrength } from '../lib/generator'
import { registerPasskey, verifyPasskey, webAuthnSupported } from '../lib/passkey'
import { useNullPass } from '../ctx'
import type { KdfProfileName } from '../types'
import type { AuthState } from '../lib/native'
import {
  LOCKOUT_MS,
  formatBlock,
  loadAuthState,
  recordFailure,
  remainingBlockMs,
  resetAuth,
} from '../lib/bruteforce'

interface LockScreenProps {
  mode: 'setup' | 'unlock'
  onCreate?: (password: string, profile: KdfProfileName, passkeyEnabled?: boolean, onProgress?: (p: number) => void) => Promise<void>
  onUnlock?: (password: string) => Promise<void>
}

function ProfilePicker({ value, onChange }: { value: KdfProfileName; onChange: (v: KdfProfileName) => void }) {
  return (
    <div className="profile-grid">
      {(Object.keys(KDF_PROFILES) as KdfProfileName[]).map((key) => {
        const p = KDF_PROFILES[key]
        const active = value === key
        return (
          <button
            key={key}
            type="button"
            className={`profile-card ${active ? 'active' : ''}`}
            onClick={() => onChange(key)}
          >
            <span className="profile-name">{p.label}</span>
            <span className="profile-desc">{p.description}</span>
            <span className="profile-meta mono">
              {p.m} KiB · t={p.t} · p={p.p}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export function LockScreen({ mode, onCreate, onUnlock }: LockScreenProps) {
  const { envelope } = useNullPass()
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [profile, setProfile] = useState<KdfProfileName>('standard')
  const [withPasskey, setWithPasskey] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState(0)
  const [step, setStep] = useState(0)
  const [auth, setAuth] = useState<AuthState | null>(null)
  const [now, setNow] = useState(() => Date.now())

  const passkeyEnabled = mode === 'unlock' && !!envelope?.auth?.passkeyEnabled
  const passkeySupported = webAuthnSupported()

  // Carrega o estado de tentativas (anti força bruta) e atualiza o relógio
  // a cada segundo para exibir o tempo restante de bloqueio.
  useEffect(() => {
    let cancelled = false
    loadAuthState().then((s) => {
      if (!cancelled) setAuth(s)
    })
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => {
      cancelled = true
      clearInterval(id)
    }
  }, [])

  const blockRemaining = mode === 'unlock' ? remainingBlockMs(auth, now) : 0

  const runDerivation = async (task: (onProgress: (p: number) => void) => Promise<void>) => {
    setBusy(true)
    setError(null)
    setProgress(0)
    try {
      await task((p) => setProgress(Math.round(p * 100)))
      setProgress(100)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha na operação.')
      setProgress(0)
    } finally {
      setBusy(false)
    }
  }

  const handleCreate = () => {
    if (password.length < 8) return setError('A senha mestre precisa de pelo menos 8 caracteres.')
    if (password !== confirm) return setError('As senhas não coincidem.')
    const s = measureStrength(password)
    if (s.score < 3) return setError('Escolha uma senha mestre mais forte (mínimo: razoável).')
    setError(null)
    void runDerivation(async (onProgress) => {
      let registered = false
      if (withPasskey && passkeySupported) {
        await registerPasskey()
        registered = true
      }
      await onCreate?.(password, profile, registered, onProgress)
      setPassword('')
      setConfirm('')
    })
  }

  const handleUnlock = () => {
    if (password.length === 0) return setError('Digite sua senha mestre.')
    setError(null)
    if (blockRemaining > 0) {
      return setError(
        `Muitas tentativas falhas. Aguarde ${formatBlock(blockRemaining)} antes de tentar novamente.`,
      )
    }
    void runDerivation(async (_onProgress) => {
      if (passkeyEnabled) {
        setStep(1)
        try {
          await verifyPasskey()
        } catch (err) {
          setStep(0)
          throw new Error('Verificação biométrica necessária para desbloquear.')
        }
      }
      try {
        await onUnlock?.(password)
        setPassword('')
        await resetAuth().catch(() => {})
        setAuth(null)
      } catch (err) {
        // senha errada → registra a falha (backoff exponencial / lockout)
        const next = await recordFailure().catch(() => null)
        if (next) setAuth(next)
        if (next && next.failures === 0 && next.lockedUntil > Date.now()) {
          throw new Error(
            `Muitas tentativas falhas. Cofre bloqueado por ${formatBlock(LOCKOUT_MS)}.`,
          )
        }
        throw err
      }
    })
  }

  const submit = mode === 'setup' ? handleCreate : handleUnlock
  const subtitle =
    mode === 'setup'
      ? 'Sua senha mestre é a única chave. Nenhuma cópia sai do seu dispositivo.'
      : 'Nada sai da sua máquina. O cofre só abre aqui.'

  return (
    <div className="lock">
      <div className="lock-card card">
        <div className="lock-head">
          <Logo size={44} />
          <h1 className="lock-title">NullPass</h1>
          <p className="lock-sub">{subtitle}</p>
        </div>

        {mode === 'setup' && (
          <>
            <ProfilePicker value={profile} onChange={setProfile} />
            <div className="lock-fields">
              <div className="field">
                <label>Senha mestre</label>
                <PasswordInput value={password} onChange={setPassword} placeholder="Mínimo 8 caracteres" autoFocus mono />
                <StrengthBar password={password} />
              </div>
              <div className="field">
                <label>Confirme a senha mestre</label>
                <PasswordInput value={confirm} onChange={setConfirm} placeholder="Repita a senha" mono />
              </div>
              {passkeySupported && (
                <button type="button" className={`btn btn-ghost passkey-opt ${withPasskey ? 'active' : ''}`} onClick={() => setWithPasskey((v) => !v)}>
                  <IconFingerprint />
                  <span>Exigir biometria (passkey) ao desbloquear</span>
                  <span className="passkey-check">{withPasskey ? '✓' : ''}</span>
                </button>
              )}
            </div>
          </>
        )}

        {mode === 'unlock' && (
          <div className="lock-fields">
            <div className="field">
              <label>{passkeyEnabled ? 'Senha mestre + biometria' : 'Senha mestre'}</label>
              <PasswordInput value={password} onChange={setPassword} placeholder="Senha mestre" autoFocus mono onEnter={submit} />
            </div>
            {passkeyEnabled && (
              <div className="lock-passkey-note">
                <IconFingerprint />
                <span>
                  {step === 1 ? 'Verificando biometria…' : 'A biometria será solicitada antes de derivar a chave.'}
                </span>
              </div>
            )}
          </div>
        )}

        {busy && (
          <div className="derive">
            <div className="derive-bar">
              <div className="derive-fill" style={{ width: `${progress}%` }} />
            </div>
            <span className="derive-label">Derivando chave com Argon2id… {progress}%</span>
          </div>
        )}

        {error && <div className="lock-error">{error}</div>}

        <div className="lock-actions">
          <button className="btn btn-primary lock-btn" onClick={submit} disabled={busy}>
            <IconShield />
            {mode === 'setup' ? 'Criar cofre' : 'Desbloquear'}
          </button>
        </div>

        <div className="lock-foot">
          <span className="lock-foot-icon">
            <IconLock />
          </span>
          <span>Criptografia AES-256-GCM · Argon2id · conhecimento zero</span>
        </div>
      </div>
    </div>
  )
}
