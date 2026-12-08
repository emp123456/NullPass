import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { NullPassContext, type Toast, type ToastKind } from './ctx'
import { LockScreen } from './components/LockScreen'
import { Dashboard } from './components/Dashboard'
import { Toasts } from './components/Toasts'
import { AppBg } from './components/AppBg'
import { Logo } from './components/Logo'
import type { BlobEnvelope, KdfProfileName, VaultData } from './types'
import { changeMasterPassword as rewrap, createVaultData, decryptVault, deriveSessionKeysForEnvelope, encryptVault, keyStore } from './lib/vault'
import { loadBlob, saveBlob, wipeBlob } from './lib/storage'
import { aesEncrypt, zeroize } from './lib/crypto'
import { clearClipboardNow } from './lib/clipboard'
import { getNativeBridge } from './lib/native'

type Phase = 'loading' | 'setup' | 'locked' | 'unlocked'

let toastId = 0

export default function App() {
  const [phase, setPhase] = useState<Phase>('loading')
  const [vault, setVault] = useState<VaultData | null>(null)
  const [envelope, setEnvelope] = useState<BlobEnvelope | null>(null)
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [autolockRemaining, setAutolockRemaining] = useState(0)
  const [lastSync, setLastSync] = useState<number | null>(null)
  const [toasts, setToasts] = useState<Toast[]>([])

  const vaultRef = useRef<VaultData | null>(null)
  const envelopeRef = useRef<BlobEnvelope | null>(null)
  const dirtyRef = useRef(false)
  const saveTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const autolockTimer = useRef<ReturnType<typeof setInterval> | null>(null)
  const lastActivity = useRef(Date.now())

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id))
  }, [])

  const toast = useCallback(
    (message: string, kind: ToastKind = 'info') => {
      const id = ++toastId
      setToasts((prev) => [...prev.slice(-3), { id, message, kind }])
      setTimeout(() => dismissToast(id), 3800)
    },
    [dismissToast],
  )

  const persistNow = useCallback(async (): Promise<void> => {
    const v = vaultRef.current
    const env = envelopeRef.current
    if (!v || !env || !keyStore.get()) {
      dirtyRef.current = false
      setDirty(false)
      return
    }
    dirtyRef.current = false
    setDirty(false)
    setSaving(true)
    try {
      const plain = new TextEncoder().encode(JSON.stringify(v))
      const res = await aesEncrypt(keyStore.get()!.encKey, plain)
      zeroize(plain)
      const next: BlobEnvelope = { ...env, auth: { passkeyEnabled: v.config.passkeyEnabled }, data: res }
      envelopeRef.current = next
      await saveBlob(next)
      setEnvelope(next)
      setLastSync(Date.now())
    } catch (err) {
      dirtyRef.current = true
      setDirty(true)
      throw err
    } finally {
      setSaving(false)
    }
  }, [])

  const schedulePersist = useCallback(() => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    saveTimer.current = setTimeout(() => {
      persistNow().catch(() => {})
    }, 450)
  }, [persistNow])

  const update = useCallback(
    (fn: (v: VaultData) => VaultData) => {
      setVault((prev) => {
        if (!prev) return prev
        const next = fn(prev)
        vaultRef.current = next
        return next
      })
      dirtyRef.current = true
      setDirty(true)
      schedulePersist()
    },
    [schedulePersist],
  )

  const enterUnlocked = useCallback(
    (data: VaultData) => {
      setVault(data)
      vaultRef.current = data
      setPhase('unlocked')
      lastActivity.current = Date.now()
      const minutes = data.config.autolockMinutes
      setAutolockRemaining(minutes * 60)
    },
    [],
  )

  const unlock = useCallback(
    async (password: string) => {
      const env = envelopeRef.current
      if (!env) throw new Error('Cofre não encontrado.')
      const { vault: data, keys } = await decryptVault(env, password)
      keyStore.set(keys)
      enterUnlocked(data)
      toast(`Cofre desbloqueado — perfil ${env.kdf.profile}`, 'success')
    },
    [toast, enterUnlocked],
  )

  const lock = useCallback(async (): Promise<void> => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    if (autolockTimer.current) {
      clearInterval(autolockTimer.current)
      autolockTimer.current = null
    }
    try {
      if (dirtyRef.current) await persistNow()
    } catch {
    }
    keyStore.clear()
    void clearClipboardNow()
    vaultRef.current = null
    setVault(null)
    setAutolockRemaining(0)
    setPhase('locked')
  }, [persistNow])

  const changeMasterPassword = useCallback(
    async (oldPw: string, newPw: string, profile: KdfProfileName) => {
      const env = envelopeRef.current
      const v = vaultRef.current
      if (!env || !v) throw new Error('Cofre bloqueado.')
      const next = await rewrap(oldPw, newPw, env, profile)
      await saveBlob(next)
      envelopeRef.current = next
      setEnvelope(next)
      const newKeys = await deriveSessionKeysForEnvelope(next, newPw)
      keyStore.set(newKeys)
      setLastSync(Date.now())
    },
    [],
  )

  const createVault = useCallback(
    async (password: string, profile: KdfProfileName, passkeyEnabled = false, onProgress?: (p: number) => void): Promise<void> => {
      const data = createVaultData(profile)
      if (passkeyEnabled) data.config.passkeyEnabled = true
      const { envelope: env, keys } = await encryptVault(data, password, profile, onProgress)
      await saveBlob(env)
      envelopeRef.current = env
      keyStore.set(keys)
      enterUnlocked(data)
      toast(`Cofre criado — perfil ${profile}`, 'success')
    },
    [toast, enterUnlocked],
  )

  const wipeVault = useCallback(async (): Promise<void> => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    if (autolockTimer.current) {
      clearInterval(autolockTimer.current)
      autolockTimer.current = null
    }
    keyStore.clear()
    void clearClipboardNow()
    vaultRef.current = null
    envelopeRef.current = null
    setVault(null)
    setPhase('setup')
    await wipeBlob()
  }, [])

  const restoreBackup = useCallback(async (env: BlobEnvelope): Promise<void> => {
    if (saveTimer.current) clearTimeout(saveTimer.current)
    if (autolockTimer.current) {
      clearInterval(autolockTimer.current)
      autolockTimer.current = null
    }
    dirtyRef.current = false
    setDirty(false)
    keyStore.clear()
    void clearClipboardNow()
    vaultRef.current = null
    envelopeRef.current = env
    setEnvelope(env)
    setVault(null)
    setPhase('locked')
  }, [])

  useEffect(() => {
    let cancelled = false
    loadBlob()
      .then((blob) => {
        if (cancelled) return
        if (blob) {
          envelopeRef.current = blob
          setEnvelope(blob)
          setPhase('locked')
        } else {
          setPhase('setup')
        }
      })
      .catch((err) => {
        if (cancelled) return
        console.error(err)
        setPhase('setup')
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    const onActivity = () => {
      lastActivity.current = Date.now()
    }
    window.addEventListener('keydown', onActivity)
    window.addEventListener('mousemove', onActivity)
    window.addEventListener('click', onActivity)
    return () => {
      window.removeEventListener('keydown', onActivity)
      window.removeEventListener('mousemove', onActivity)
      window.removeEventListener('click', onActivity)
    }
  }, [])

  useEffect(() => {
    if (phase !== 'unlocked') return
    if (autolockTimer.current) clearInterval(autolockTimer.current)
    autolockTimer.current = setInterval(() => {
      const minutes = vaultRef.current?.config.autolockMinutes ?? 5
      const max = minutes * 60
      const elapsed = (Date.now() - lastActivity.current) / 1000
      const remaining = Math.max(0, max - elapsed)
      setAutolockRemaining(Math.floor(remaining))
      if (remaining <= 0) {
        if (autolockTimer.current) clearInterval(autolockTimer.current)
        autolockTimer.current = null
        toast('Cofre bloqueado por inatividade.', 'info')
        lock()
      }
    }, 1000)
    return () => {
      if (autolockTimer.current) clearInterval(autolockTimer.current)
      autolockTimer.current = null
    }
  }, [phase, lock, toast])

  const native = getNativeBridge()

  useEffect(() => {
    if (!native) return
    const off = native.onLock(() => {
      void lock()
    })
    return off
  }, [native, lock])

  const ctxValue = useMemo(
    () => ({
      vault: vault as VaultData,
      envelope,
      dirty,
      saving,
      autolockRemaining,
      lastSync,
      update,
      persistNow,
      lock,
      changeMasterPassword,
      wipeVault,
      restoreBackup,
      toast,
      toasts,
      dismissToast,
    }),
    [vault, envelope, dirty, saving, autolockRemaining, lastSync, update, persistNow, lock, changeMasterPassword, wipeVault, restoreBackup, toast, toasts, dismissToast],
  )

  return (
    <NullPassContext.Provider value={ctxValue}>
      <AppBg />
      {phase === 'loading' && (
        <div className="boot">
          <Logo size={54} />
          <div className="boot-dots">
            <span />
            <span />
            <span />
          </div>
        </div>
      )}
      {phase === 'setup' && <LockScreen mode="setup" onCreate={createVault} />}
      {phase === 'locked' && <LockScreen mode="unlock" onUnlock={unlock} />}
      {phase === 'unlocked' && vault && <Dashboard />}
      <Toasts />
    </NullPassContext.Provider>
  )
}
