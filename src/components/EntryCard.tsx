import { useState } from 'react'
import type { VaultEntry } from '../types'
import { useNullPass } from '../ctx'
import { measureStrength } from '../lib/generator'
import { copySecret, CLIPBOARD_CLEAR_SECONDS } from '../lib/clipboard'
import { IconCopy, IconEdit, IconEye, IconEyeOff, IconNote, IconTrash, IconUser } from './Icons'

interface EntryCardProps {
  entry: VaultEntry
  color?: string
  isNote?: boolean
  onEdit: () => void
  onDelete: () => void
}

function normalizeUrl(raw: string): string | null {
  const url = raw.trim()
  if (!url) return null
  return /^https?:\/\//i.test(url) ? url : `https://${url}`
}

function hostOf(url: string): string {
  return url.replace(/^https?:\/\//, '').replace(/\/.*$/, '')
}

export function EntryCard({ entry, color, isNote, onEdit, onDelete }: EntryCardProps) {
  const { toast } = useNullPass()
  const [revealed, setRevealed] = useState(false)

  const copy = async (text: string, label: string) => {
    const ok = await copySecret(text)
    toast(ok ? `${label} copiado — clipboard será apagado em ${CLIPBOARD_CLEAR_SECONDS}s.` : 'Não foi possível copiar.', ok ? 'success' : 'error')
  }

  const strength = entry.password ? measureStrength(entry.password) : null
  const strengthColor = ['', '#f87171', '#fbbf24', '#a78bfa', '#4ade80', '#4ade80'][strength?.score ?? 0]

  const avatar = entry.name.trim().charAt(0).toUpperCase() || (isNote ? 'N' : '?')

  return (
    <div className={`entry-card ${isNote ? 'note' : ''} ${revealed ? 'revealed' : ''}`}>
      <div
        className="entry-main"
        role="button"
        tabIndex={0}
        onClick={onEdit}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            onEdit()
          }
        }}
      >
        <span className={`avatar ${isNote ? 'avatar-note' : ''}`}>{isNote ? <IconNote /> : avatar}</span>
        <span className="entry-info">
          <span className="entry-name">
            {entry.name || 'Sem nome'}
            {isNote && <span className="entry-tag note-tag">nota</span>}
          </span>
          {!isNote && entry.url && (
            <span className="entry-url">
              <a
                className="entry-url-link"
                href={normalizeUrl(entry.url) ?? '#'}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                title="Abrir no navegador"
              >
                {hostOf(entry.url)}
              </a>
            </span>
          )}
          <span className="entry-sub">
            {isNote ? (
              <span className="entry-notes-preview">{entry.notes.slice(0, 80) || 'Sem conteúdo'}</span>
            ) : (
              entry.username && <span>{entry.username}</span>
            )}
          </span>
        </span>
        {color && <span className="entry-cat" style={{ background: color }} title="Categoria" />}
      </div>

      <div className="entry-actions">
        {!isNote && entry.password && (
          <>
            <button className="btn btn-ghost btn-icon" title={revealed ? 'Ocultar' : 'Revelar senha'} onClick={() => setRevealed((v) => !v)}>
              {revealed ? <IconEyeOff /> : <IconEye />}
            </button>
            <button className="btn btn-ghost btn-icon" title="Copiar senha" onClick={() => copy(entry.password, 'Senha')}>
              <IconCopy />
            </button>
            {strength && (
              <span className="strength-dot" title={`${strength.label} · ${strength.bits} bits`} style={{ background: strengthColor }} />
            )}
          </>
        )}
        {!isNote && entry.username && (
          <button className="btn btn-ghost btn-icon" title="Copiar usuário/e-mail" onClick={() => copy(entry.username, 'Usuário')}>
            <IconUser />
          </button>
        )}
        {isNote && (
          <button className="btn btn-ghost btn-icon" title="Copiar nota" onClick={() => copy(entry.notes, 'Nota')}>
            <IconCopy />
          </button>
        )}
        <button className="btn btn-ghost btn-icon" title="Editar" onClick={onEdit}>
          <IconEdit />
        </button>
        <button className="btn btn-ghost btn-icon danger" title="Excluir" onClick={onDelete}>
          <IconTrash />
        </button>
      </div>

      {revealed && !isNote && (
        <div className="entry-revealed">
          <span className="mono">{entry.password}</span>
          {strength && (
            <span className="faint" style={{ color: strengthColor }}>
              {strength.bits} bits
            </span>
          )}
        </div>
      )}
    </div>
  )
}
