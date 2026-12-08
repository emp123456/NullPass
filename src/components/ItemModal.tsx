import { useState } from 'react'
import { useNullPass } from '../ctx'
import type { ItemKind, VaultEntry } from '../types'
import { newEntry } from '../lib/vault'
import { uuid } from '../lib/crypto'
import { PasswordInput } from './ui'
import { IconDice, IconGlobe, IconKey, IconLock, IconEye, IconNote, IconPlus, IconTrash, IconUser, IconX } from './Icons'
import { GeneratorModal } from './GeneratorModal'
import { ConfirmDialog } from './ConfirmDialog'

interface ItemModalProps {
  kind: ItemKind
  initial?: VaultEntry | null
  onClose: () => void
}

export function ItemModal({ kind, initial, onClose }: ItemModalProps) {
  const { vault, update, toast } = useNullPass()
  const isEdit = !!initial
  const [entry, setEntry] = useState<VaultEntry>(() =>
    initial
      ? JSON.parse(JSON.stringify(initial))
      : { ...newEntry(), categoryId: vault.categories[0]?.id ?? null },
  )
  const [showGenerator, setShowGenerator] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const set = (patch: Partial<VaultEntry>) => setEntry((prev) => ({ ...prev, ...patch }))

  const updateField = (fieldId: string, patch: Partial<VaultEntry['customFields'][number]>) => {
    setEntry((prev) => ({
      ...prev,
      customFields: prev.customFields.map((f) => (f.id === fieldId ? { ...f, ...patch } : f)),
    }))
  }

  const addField = () => {
    setEntry((prev) => ({
      ...prev,
      customFields: [...prev.customFields, { id: uuid(), label: '', value: '', secret: false }],
    }))
  }

  const removeField = (fieldId: string) => {
    setEntry((prev) => ({ ...prev, customFields: prev.customFields.filter((f) => f.id !== fieldId) }))
  }

  const save = () => {
    if (!entry.name.trim()) {
      toast('O nome do item é obrigatório.', 'error')
      return
    }
    update((v) => {
      const now = Date.now()
      const clean = { ...entry, name: entry.name.trim(), updatedAt: now }
      if (isEdit) {
        const list = kind === 'note' ? v.notes : v.entries
        return {
          ...v,
          entries: kind === 'note' ? v.entries : v.entries.map((e) => (e.id === clean.id ? clean : e)),
          notes: kind === 'note' ? list.map((e) => (e.id === clean.id ? clean : e)) : v.notes,
        }
      }
      clean.createdAt = now
      if (kind === 'note') return { ...v, notes: [clean, ...v.notes] }
      return { ...v, entries: [clean, ...v.entries] }
    })
    toast(isEdit ? 'Item atualizado.' : 'Item adicionado.', 'success')
    onClose()
  }

  const remove = () => {
    update((v) => ({
      ...v,
      entries: kind === 'note' ? v.entries : v.entries.filter((e) => e.id !== entry.id),
      notes: kind === 'note' ? v.notes.filter((e) => e.id !== entry.id) : v.notes,
    }))
    toast('Item removido.', 'info')
    onClose()
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal" role="dialog" aria-modal="true">
        <div className="modal-header">
          <div className="modal-title-row">
            <span className="kind-badge">{kind === 'note' ? <IconNote /> : <IconKey />}</span>
            <div>
              <h3 className="modal-title">{isEdit ? 'Editar item' : kind === 'note' ? 'Nova nota segura' : 'Nova senha'}</h3>
              <p className="modal-sub">
                {isEdit ? 'Editado por último em ' + new Date(entry.updatedAt).toLocaleString('pt-BR') : 'Tudo é criptografado localmente.'}
              </p>
            </div>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Fechar">
            <IconX />
          </button>
        </div>

        <div className="modal-body">
          <div className="field">
            <label>Nome *</label>
            <input className="input" value={entry.name} placeholder={kind === 'note' ? 'Título da nota' : 'Ex.: GitHub'} autoFocus onChange={(e) => set({ name: e.target.value })} />
          </div>

          {kind === 'password' && (
            <>
              <div className="grid-2">
                <div className="field">
                  <label>Usuário / e-mail</label>
                  <div className="input-affix">
                    <span className="input-affix-icon"><IconUser /></span>
                    <input className="input" value={entry.username} placeholder="usuario@exemplo.com" onChange={(e) => set({ username: e.target.value })} />
                  </div>
                </div>
                <div className="field">
                  <label>URL</label>
                  <div className="input-affix">
                    <span className="input-affix-icon"><IconGlobe /></span>
                    <input className="input" value={entry.url} placeholder="https://" onChange={(e) => set({ url: e.target.value })} />
                  </div>
                </div>
              </div>

              <div className="field">
                <label>Senha</label>
                <div className="pw-with-action">
                  <PasswordInput value={entry.password} onChange={(v) => set({ password: v })} placeholder="Senha" mono />
                  <button className="btn btn-sm" onClick={() => setShowGenerator(true)} title="Gerar senha">
                    <IconDice />
                    Gerar
                  </button>
                </div>
              </div>
            </>
          )}

          <div className="field">
            <label>Categoria</label>
            <div className="chip-row">
              {vault.categories.map((c) => (
                <button key={c.id} type="button" className={`chip ${entry.categoryId === c.id ? 'active' : ''}`} onClick={() => set({ categoryId: c.id })}>
                  <span className="dot" style={{ background: c.color }} />
                  {c.name}
                </button>
              ))}
            </div>
          </div>

          <div className="field">
            <label>Notas</label>
            <textarea className="input" value={entry.notes} placeholder="Anotações…" onChange={(e) => set({ notes: e.target.value })} />
          </div>

          <div className="custom-fields">
            <div className="custom-fields-head">
              <span>Campos personalizados</span>
              <button className="btn btn-sm btn-ghost" onClick={addField}>
                <IconPlus />
                Adicionar
              </button>
            </div>
            {entry.customFields.length === 0 && <p className="faint custom-empty">Nenhum campo extra. Adicione como chave, PIN, pergunta de segurança…</p>}
            {entry.customFields.map((f) => (
              <div key={f.id} className="custom-row">
                <input
                  className="input custom-label"
                  placeholder="Rótulo"
                  value={f.label}
                  onChange={(e) => updateField(f.id, { label: e.target.value })}
                />
                <input
                  className="input custom-value mono"
                  type={f.secret ? 'password' : 'text'}
                  placeholder="Valor"
                  value={f.value}
                  onChange={(e) => updateField(f.id, { value: e.target.value })}
                />
                <button
                  type="button"
                  className={`btn btn-sm secret-toggle ${f.secret ? 'active' : ''}`}
                  title={f.secret ? 'Campo secreto (oculto)' : 'Campo visível'}
                  onClick={() => updateField(f.id, { secret: !f.secret })}
                >
                  {f.secret ? <IconLock /> : <IconEye />}
                </button>
                <button type="button" className="btn btn-sm btn-ghost danger" onClick={() => removeField(f.id)} aria-label="Remover campo">
                  <IconTrash />
                </button>
              </div>
            ))}
          </div>
        </div>

        <div className="modal-footer">
          {isEdit && (
            <button className="btn btn-danger" onClick={() => setConfirmDelete(true)}>
              <IconTrash />
              Excluir
            </button>
          )}
          <button className="btn" onClick={onClose}>
            Cancelar
          </button>
          <button className="btn btn-primary" onClick={save}>
            {isEdit ? 'Salvar alterações' : 'Adicionar'}
          </button>
        </div>
      </div>

      {showGenerator && (
        <GeneratorModal
          onPick={(pw) => {
            set({ password: pw })
            setShowGenerator(false)
          }}
          onClose={() => setShowGenerator(false)}
        />
      )}

      {confirmDelete && (
        <ConfirmDialog
          title="Excluir item"
          message={`Tem certeza que deseja excluir "${entry.name || 'este item'}"? Esta ação não pode ser desfeita.`}
          onConfirm={remove}
          onCancel={() => setConfirmDelete(false)}
        />
      )}
    </div>
  )
}
