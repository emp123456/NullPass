import { useRef, useState, type ChangeEvent } from 'react'
import { useNullPass } from '../ctx'
import { KDF_PROFILES } from '../lib/crypto'
import { registerPasskey, webAuthnSupported } from '../lib/passkey'
import { exportToCsv, exportToJson, parseCsvImport, parseJsonImport, downloadText, type ExportItem } from '../lib/exportImport'
import { createBackupEnvelope, isBackupPasswordStrong } from '../lib/vault'
import { saveBlob } from '../lib/storage'
import { getNativeBridge } from '../lib/native'
import { uuid } from '../lib/crypto'
import { PasswordInput, Select, Toggle, Field } from './ui'
import { ConfirmDialog } from './ConfirmDialog'
import {
  IconDownload,
  IconRefresh,
  IconShield,
  IconTrash,
  IconUpload,
  IconX,
} from './Icons'
import type { BlobEnvelope, KdfProfileName, VaultData, VaultEntry } from '../types'

const AUTOLOCK_OPTIONS = [
  { value: '1', label: '1 minuto' },
  { value: '3', label: '3 minutos' },
  { value: '5', label: '5 minutos' },
  { value: '10', label: '10 minutos' },
  { value: '30', label: '30 minutos' },
  { value: '0', label: 'Nunca (não recomendado)' },
]

interface SettingsModalProps {
  onClose: () => void
}

export function SettingsModal({ onClose }: SettingsModalProps) {
  const { vault, envelope, update, changeMasterPassword, wipeVault, restoreBackup, persistNow, toast } = useNullPass()
  const fileRef = useRef<HTMLInputElement>(null)

  const [oldPw, setOldPw] = useState('')
  const [newPw, setNewPw] = useState('')
  const [confirmPw, setConfirmPw] = useState('')
  const [pwProfile, setPwProfile] = useState<KdfProfileName>(envelope?.kdf.profile ?? 'standard')
  const [applyPw, setApplyPw] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirmWipe, setConfirmWipe] = useState(false)
  const [confirmExportPlain, setConfirmExportPlain] = useState(false)
  const [exportFormat, setExportFormat] = useState<'json' | 'csv'>('json')
  const [backupPw, setBackupPw] = useState('')
  const [backupPwConfirm, setBackupPwConfirm] = useState('')
  const [confirmBackup, setConfirmBackup] = useState(false)

  const passkeySupported = webAuthnSupported()

  const updateConfig = (patch: Partial<VaultData['config']>) => {
    update((v) => ({ ...v, config: { ...v.config, ...patch, updatedAt: Date.now() } }))
  }

  const setAutolock = (minutes: number) => {
    updateConfig({ autolockMinutes: minutes })
    toast(`Auto-lock: ${minutes === 0 ? 'desativado' : `${minutes} min`}`, 'success')
  }

  const changePw = async () => {
    if (newPw.length < 8) return toast('A nova senha mestre precisa de pelo menos 8 caracteres.', 'error')
    if (newPw !== confirmPw) return toast('As novas senhas não coincidem.', 'error')
    setBusy(true)
    try {
      await changeMasterPassword(oldPw, newPw, pwProfile)
      setOldPw('')
      setNewPw('')
      setConfirmPw('')
      toast('Senha mestre alterada com sucesso.', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Falha ao alterar a senha mestre.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const applyProfile = async () => {
    const current = envelope?.kdf.profile ?? 'standard'
    if (pwProfile === current) return toast(`Este modo (${KDF_PROFILES[pwProfile].label}) já está ativo.`, 'info')
    if (!applyPw) return toast('Digite sua senha mestre para confirmar.', 'error')
    setBusy(true)
    try {
      await changeMasterPassword(applyPw, applyPw, pwProfile)
      setApplyPw('')
      toast(`Modo de segurança alterado para ${KDF_PROFILES[pwProfile].label}.`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Falha ao aplicar o modo.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const enablePasskey = async () => {
    try {
      const { credentialId } = await registerPasskey()
      updateConfig({ passkeyEnabled: true, passkeyCredentialId: credentialId })
      await persistNow()
      toast('Passkey ativada. A biometria agora é exigida.', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Falha ao ativar passkey.', 'error')
    }
  }

  const disablePasskey = () => {
    updateConfig({ passkeyEnabled: false, passkeyCredentialId: null })
    toast('Passkey desativada.', 'info')
  }

  const exportEncrypted = () => {
    if (!envelope) return
    downloadText(`nullpass-backup-${new Date().toISOString().slice(0, 10)}.np`, JSON.stringify(envelope, null, 2))
    toast('Backup criptografado exportado.', 'success')
  }

  const exportSecondaryBackup = async () => {
    if (!isBackupPasswordStrong(backupPw)) return toast('A chave secundária precisa de pelo menos 8 caracteres.', 'error')
    if (backupPw !== backupPwConfirm) return toast('As chaves secundárias não coincidem.', 'error')
    setBusy(true)
    try {
      const env = await createBackupEnvelope(vault, backupPw, envelope?.kdf.profile ?? 'standard')
      downloadText(`nullpass-backup-externo-${new Date().toISOString().slice(0, 10)}.backup`, JSON.stringify(env, null, 2))
      setBackupPw('')
      setBackupPwConfirm('')
      toast('Backup externo gerado com chave secundária.', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Falha ao gerar backup externo.', 'error')
    } finally {
      setBusy(false)
    }
  }

  const doExportPlain = () => {
    const filename = `nullpass-export-${new Date().toISOString().slice(0, 10)}.${exportFormat}`
    downloadText(filename, exportFormat === 'json' ? exportToJson(vault) : exportToCsv(vault), 'application/octet-stream')
    setConfirmExportPlain(false)
    toast('Exportação concluída. Guarde este arquivo em local seguro.', 'success')
  }

  const native = getNativeBridge()

  const parseAndImport = async (text: string, fileName: string) => {
    try {
      let items: ExportItem[]
      if (fileName.toLowerCase().endsWith('.json')) items = parseJsonImport(text)
      else items = parseCsvImport(text)

      let imported = 0
      update((v) => {
        const next: VaultData = JSON.parse(JSON.stringify(v))
        const catName = new Map(next.categories.map((c) => [c.name, c.id]))
        const ensureCat = (name: string) => {
          const trimmed = name.trim()
          if (!trimmed) return null
          let id = catName.get(trimmed)
          if (!id) {
            id = uuid()
            next.categories.push({ id, name: trimmed, color: '#a78bfa' })
            catName.set(trimmed, id)
          }
          return id
        }
        for (const it of items) {
          const now = Date.now()
          const entry: VaultEntry = {
            id: uuid(),
            name: it.nome || 'Sem nome',
            username: it.usuario ?? '',
            password: it.senha ?? '',
            url: it.url ?? '',
            notes: it.notas ?? '',
            categoryId: ensureCat(it.categoria ?? ''),
            customFields: [],
            createdAt: now,
            updatedAt: now,
          }
          if (it.tipo === 'nota' || (it.nome && !it.senha && !it.usuario && !it.url)) {
            next.notes.unshift({ ...entry, password: '', username: '', url: '' })
          } else {
            next.entries.unshift(entry)
          }
          imported++
        }
        return next
      })
      toast(`Importados ${imported} itens.`, 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Falha ao importar arquivo.', 'error')
    }
  }

  const onImportFile = async (e: ChangeEvent<HTMLInputElement>) => {
    if (native) {
      const picked = await native.pickAndReadText('.json,.csv')
      if (picked) await parseAndImport(picked.text, picked.name)
      return
    }
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    await parseAndImport(await file.text(), file.name)
  }

  const parseAndRestore = async (text: string) => {
    try {
      const parsed = JSON.parse(text) as BlobEnvelope
      if (!parsed?.v || !parsed?.kdf || !parsed?.data || !parsed?.check) throw new Error('Arquivo de backup inválido.')
      await saveBlob(parsed)
      await restoreBackup(parsed)
      toast('Backup restaurado. Desbloqueie com sua senha mestre.', 'success')
    } catch (err) {
      toast(err instanceof Error ? err.message : 'Falha ao restaurar backup.', 'error')
    }
  }

  const restoreBackupFromFile = async (e: ChangeEvent<HTMLInputElement>) => {
    if (native) {
      const picked = await native.pickAndReadText('.np,.backup,application/json')
      if (picked) await parseAndRestore(picked.text)
      return
    }
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    await parseAndRestore(await file.text())
  }

  const doWipe = async () => {
    setConfirmWipe(false)
    await wipeVault()
    toast('Cofre apagado permanentemente.', 'info')
  }

  const pwProfileOptions = (Object.keys(KDF_PROFILES) as KdfProfileName[]).map((k) => ({ value: k, label: KDF_PROFILES[k].label }))

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-wide" role="dialog" aria-modal="true">
        <div className="modal-header">
          <div className="modal-title-row">
            <span className="kind-badge accent"><IconShield /></span>
            <div>
              <h3 className="modal-title">Configurações</h3>
              <p className="modal-sub">Segurança do cofre local</p>
            </div>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Fechar">
            <IconX />
          </button>
        </div>

        <div className="modal-body settings-body">
          <section className="settings-section">
            <h4 className="settings-title">Auto-lock</h4>
            <div className="settings-row">
              <div className="settings-text">
                <p>Bloqueio automático por inatividade</p>
                <span className="faint">Requer a senha mestre novamente após o tempo ocioso. Trocar de janela não trava o cofre.</span>
              </div>
              <Select
                value={String(vault.config.autolockMinutes)}
                onChange={(v) => setAutolock(Number(v))}
                options={AUTOLOCK_OPTIONS}
              />
            </div>
          </section>

          <section className="settings-section">
            <h4 className="settings-title">Autenticação biométrica</h4>
            <Toggle
              checked={vault.config.passkeyEnabled}
              onChange={(on) => (on ? enablePasskey() : disablePasskey())}
              disabled={!passkeySupported}
              label={vault.config.passkeyEnabled ? 'Passkey ativa' : 'Passkey desativada'}
              description={
                passkeySupported
                  ? vault.config.passkeyEnabled
                    ? 'A biometria será solicitada antes da senha mestre.'
                    : 'Exigir biometria do dispositivo ao desbloquear.'
                  : 'Seu navegador não suporta WebAuthn aqui.'
              }
            />
          </section>

          <section className="settings-section">
            <h4 className="settings-title">Senha mestre</h4>
            <div className="settings-grid">
              <Field label="Senha atual">
                <PasswordInput value={oldPw} onChange={setOldPw} placeholder="Senha atual" mono />
              </Field>
              <Field label="Nova senha">
                <PasswordInput value={newPw} onChange={setNewPw} placeholder="Nova senha" mono />
              </Field>
              <Field label="Confirmar nova senha">
                <PasswordInput value={confirmPw} onChange={setConfirmPw} placeholder="Confirmar" mono />
              </Field>
            </div>
            <button className="btn btn-primary btn-sm" disabled={busy} onClick={changePw}>
              <IconRefresh />
              {busy ? 'Processando…' : 'Alterar senha mestre'}
            </button>
          </section>

          <section className="settings-section">
            <h4 className="settings-title">Modo de segurança (KDF)</h4>
            <div className="settings-row">
              <div className="settings-text">
                <p>Derivação da chave a partir da senha mestre</p>
                <span className="faint">
                  Modo atual: {KDF_PROFILES[envelope?.kdf.profile ?? 'standard'].label}. Os modos Alto e Paranóico deixam o desbloqueio mais lento, mas tornam o cofre muito mais difícil de quebrar.
                </span>
              </div>
              <Select value={pwProfile} onChange={(v) => setPwProfile(v as KdfProfileName)} options={pwProfileOptions} />
            </div>
            <div className="settings-row">
              <div className="settings-text">
                <p>Confirme com sua senha mestre</p>
                <span className="faint">O cofre é re-criptografado com o novo modo.</span>
              </div>
              <div className="pw-confirm-row">
                <PasswordInput value={applyPw} onChange={setApplyPw} placeholder="Senha mestre atual" mono />
                <button className="btn btn-primary btn-sm" disabled={busy} onClick={applyProfile}>
                  <IconRefresh />
                  {busy ? 'Processando…' : 'Aplicar modo'}
                </button>
              </div>
            </div>
          </section>

          <section className="settings-section">
            <h4 className="settings-title">Backup e exportação</h4>
            <div className="settings-row">
              <div className="settings-text">
                <p>Backup criptografado (.np)</p>
                <span className="faint">Cópia exata do cofre. Restaurável apenas com a senha mestre.</span>
              </div>
              <button className="btn btn-sm" onClick={exportEncrypted}>
                <IconDownload />
                Exportar backup
              </button>
            </div>
            <div className="settings-row">
              <div className="settings-text">
                <p>Backup externo com chave secundária (.backup)</p>
                <span className="faint">
                  Gera um arquivo cifrado com uma chave independente da senha mestre. Ideal para pendrive/HD externo: mesmo se o cofre principal for comprometido, o backup continua isolado.
                </span>
              </div>
              <button className="btn btn-sm" onClick={() => setConfirmBackup(true)}>
                <IconDownload />
                Gerar backup externo
              </button>
            </div>
            <div className="settings-row">
              <div className="settings-text">
                <p>Restaurar backup criptografado</p>
                <span className="faint">Substitui o cofre atual pelo arquivo selecionado.</span>
              </div>
              <label className="btn btn-sm file-btn">
                <IconUpload />
                Escolher arquivo
                <input type="file" accept=".np,.backup,application/json" hidden onChange={restoreBackupFromFile} />
              </label>
            </div>
            <div className="settings-row">
              <div className="settings-text">
                <p>Exportar em texto claro (JSON/CSV)</p>
                <span className="faint">Sem criptografia. Use apenas em dispositivos confiáveis.</span>
              </div>
              <div className="settings-row-inline">
                <Select value={exportFormat} onChange={(v) => setExportFormat(v as 'json' | 'csv')} options={[{ value: 'json', label: 'JSON' }, { value: 'csv', label: 'CSV' }]} />
                <button className="btn btn-sm" onClick={() => setConfirmExportPlain(true)}>
                  <IconDownload />
                  Exportar
                </button>
              </div>
            </div>
            <div className="settings-row">
              <div className="settings-text">
                <p>Importar de JSON/CSV</p>
                <span className="faint">Adiciona os itens ao cofre atual (com categorias).</span>
              </div>
              <label className="btn btn-sm file-btn">
                <IconUpload />
                Escolher arquivo
                <input type="file" accept=".json,.csv,application/json,text/csv" hidden onChange={onImportFile} ref={fileRef} />
              </label>
            </div>
          </section>

          <section className="settings-section danger-zone">
            <h4 className="settings-title danger-title">Zona de perigo</h4>
            <div className="settings-row">
              <div className="settings-text">
                <p>Apagar cofre permanentemente</p>
                <span className="faint">Remove o arquivo criptografado do disco. Sem recuperação.</span>
              </div>
              <button className="btn btn-sm btn-danger" onClick={() => setConfirmWipe(true)}>
                <IconTrash />
                Apagar tudo
              </button>
            </div>
          </section>
        </div>
      </div>

      {confirmWipe && (
        <ConfirmDialog
          title="Apagar o cofre?"
          message="Todo o cofre criptografado será removido permanentemente do disco. Não há como recuperar os dados. Deseja continuar?"
          confirmLabel="Apagar permanentemente"
          danger
          onConfirm={doWipe}
          onCancel={() => setConfirmWipe(false)}
        />
      )}

      {confirmExportPlain && (
        <ConfirmDialog
          title="Exportar em texto claro?"
          message="O arquivo conterá todas as senhas SEM criptografia. Qualquer pessoa com acesso a ele poderá ler. Tem certeza?"
          confirmLabel="Exportar mesmo assim"
          danger
          onConfirm={doExportPlain}
          onCancel={() => setConfirmExportPlain(false)}
        />
      )}

      {confirmBackup && (
        <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && setConfirmBackup(false)}>
          <div className="modal modal-sm" role="dialog" aria-modal="true">
            <div className="modal-header">
              <div className="modal-title-row">
                <span className="kind-badge accent"><IconShield /></span>
                <div>
                  <h3 className="modal-title">Chave secundária do backup</h3>
                  <p className="modal-sub">Define uma chave separada para cifrar o backup externo</p>
                </div>
              </div>
              <button className="btn btn-ghost btn-icon" onClick={() => setConfirmBackup(false)} aria-label="Fechar">
                <IconX />
              </button>
            </div>
            <div className="modal-body">
              <div className="field">
                <label>Chave secundária (mín. 8 caracteres)</label>
                <PasswordInput value={backupPw} onChange={setBackupPw} placeholder="Não use sua senha mestre" mono autoFocus />
              </div>
              <div className="field">
                <label>Confirmar chave secundária</label>
                <PasswordInput value={backupPwConfirm} onChange={setBackupPwConfirm} placeholder="Repita a chave" mono onEnter={exportSecondaryBackup} />
              </div>
              <p className="faint">
                Use uma chave diferente da senha mestre. O arquivo só abre com esta chave — guarde em local físico seguro.
              </p>
            </div>
            <div className="modal-footer">
              <button className="btn" onClick={() => setConfirmBackup(false)}>Cancelar</button>
              <button className="btn btn-primary" disabled={busy} onClick={exportSecondaryBackup}>
                {busy ? 'Processando…' : 'Gerar e baixar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
