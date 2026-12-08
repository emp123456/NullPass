import { useMemo, useState } from 'react'
import { useNullPass } from '../ctx'
import type { ItemKind, VaultEntry } from '../types'
import { measureStrength } from '../lib/generator'
import { EntryCard } from './EntryCard'
import { HealthView } from './HealthView'
import { ItemModal } from './ItemModal'
import { GeneratorModal } from './GeneratorModal'
import { SettingsModal } from './SettingsModal'
import { ConfirmDialog } from './ConfirmDialog'
import { Logo } from './Logo'
import {
  IconDice,
  IconFolder,
  IconKey,
  IconLock,
  IconLogout,
  IconNote,
  IconPlus,
  IconSearch,
  IconSettings,
  IconShield,
} from './Icons'

type View = { type: 'all' } | { type: 'notes' } | { type: 'health' } | { type: 'category'; id: string }

function formatCountdown(seconds: number): string {
  if (seconds <= 0) return ''
  const m = Math.floor(seconds / 60)
  const s = seconds % 60
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
}

export function Dashboard() {
  const { vault, update, lock, toast, dirty, saving, autolockRemaining } = useNullPass()
  const [query, setQuery] = useState('')
  const [view, setView] = useState<View>({ type: 'all' })
  const [itemModal, setItemModal] = useState<{ kind: ItemKind; initial?: VaultEntry | null } | null>(null)
  const [generatorOpen, setGeneratorOpen] = useState(false)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [pendingDelete, setPendingDelete] = useState<VaultEntry | null>(null)
  const [pendingDeleteCategory, setPendingDeleteCategory] = useState<string | null>(null)
  const [newCatName, setNewCatName] = useState('')

  const categoryById = useMemo(() => {
    const map = new Map<string, { name: string; color: string; count: number }>()
    for (const c of vault.categories) map.set(c.id, { name: c.name, color: c.color, count: 0 })
    for (const e of vault.entries) {
      if (e.categoryId) {
        const c = map.get(e.categoryId)
        if (c) c.count++
      }
    }
    return map
  }, [vault])

  const { entries, notes } = vault

  const healthIssues = useMemo(() => {
    const withPw = entries.filter((e) => e.password.length > 0)
    const noPassword = entries.length - withPw.length
    const byPw = new Map<string, number>()
    for (const e of withPw) byPw.set(e.password, (byPw.get(e.password) ?? 0) + 1)
    let weak = 0
    let reused = 0
    for (const [pw, count] of byPw) {
      if (count > 1) reused += count
      if (measureStrength(pw).score <= 2) weak++
    }
    return weak + reused + noPassword
  }, [entries])

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const matches = (e: VaultEntry) => {
      if (!q) return true
      return (
        e.name.toLowerCase().includes(q) ||
        e.username.toLowerCase().includes(q) ||
        e.url.toLowerCase().includes(q) ||
        e.notes.toLowerCase().includes(q) ||
        e.customFields.some((f) => f.label.toLowerCase().includes(q) || f.value.toLowerCase().includes(q))
      )
    }

    if (view.type === 'notes') return { items: notes.filter(matches), isNotes: true }
    if (view.type === 'category') return { items: entries.filter((e) => e.categoryId === view.id).filter(matches), isNotes: false }
    return { items: entries.filter(matches), isNotes: false }
  }, [view, query, entries, notes])

  const currentTitle =
    view.type === 'notes'
      ? 'Notas seguras'
      : view.type === 'health'
        ? 'Saúde do cofre'
        : view.type === 'category'
          ? categoryById.get(view.id)?.name ?? 'Categoria'
          : 'Todas as senhas'

  const addCategory = () => {
    const name = newCatName.trim()
    if (!name) return
    if (vault.categories.some((c) => c.name.toLowerCase() === name.toLowerCase())) {
      toast('Categoria já existe.', 'error')
      return
    }
    const colors = ['#a78bfa', '#60a5fa', '#34d399', '#f472b6', '#fbbf24', '#f87171', '#22d3ee', '#fb923c']
    const color = colors[vault.categories.length % colors.length]
    update((v) => ({ ...v, categories: [...v.categories, { id: crypto.randomUUID(), name, color }] }))
    setNewCatName('')
    toast('Categoria criada.', 'success')
  }

  const deleteCategory = (id: string) => {
    const cat = categoryById.get(id)
    update((v) => ({
      ...v,
      categories: v.categories.filter((c) => c.id !== id),
      entries: v.entries.map((e) => (e.categoryId === id ? { ...e, categoryId: null } : e)),
    }))
    toast(cat ? `Categoria "${cat.name}" removida.` : 'Categoria removida.', 'info')
    if (view.type === 'category' && view.id === id) setView({ type: 'all' })
    setPendingDeleteCategory(null)
  }

  const deleteEntry = (entry: VaultEntry, isNote: boolean) => {
    update((v) => ({
      ...v,
      entries: isNote ? v.entries : v.entries.filter((e) => e.id !== entry.id),
      notes: isNote ? v.notes.filter((e) => e.id !== entry.id) : v.notes,
    }))
    toast('Item removido.', 'info')
    setPendingDelete(null)
  }

  const totalCount = entries.length
  const notesCount = notes.length

  return (
    <div className="dashboard">
      <aside className="sidebar">
        <div className="brand">
          <Logo size={30} />
          <div className="brand-text">
            <span className="brand-name">NullPass</span>
            <span className="brand-sub">cofre local</span>
          </div>
        </div>

        <nav className="nav">
          <button className={`nav-item ${view.type === 'all' ? 'active' : ''}`} onClick={() => setView({ type: 'all' })}>
            <IconKey />
            <span>Senhas</span>
            <span className="nav-count">{totalCount}</span>
          </button>
          <button className={`nav-item ${view.type === 'notes' ? 'active' : ''}`} onClick={() => setView({ type: 'notes' })}>
            <IconNote />
            <span>Notas seguras</span>
            <span className="nav-count">{notesCount}</span>
          </button>
          <button className={`nav-item ${view.type === 'health' ? 'active' : ''}`} onClick={() => setView({ type: 'health' })}>
            <IconShield />
            <span>Saúde</span>
            <span className="nav-count">{healthIssues}</span>
          </button>
        </nav>

        <div className="sidebar-section-title">Categorias</div>
        <div className="cat-list">
          {vault.categories.map((c) => {
            const info = categoryById.get(c.id)
            const active = view.type === 'category' && view.id === c.id
            return (
              <div key={c.id} className={`cat-row ${active ? 'active' : ''}`}>
                <button className="cat-btn" onClick={() => setView({ type: 'category', id: c.id })}>
                  <span className="dot" style={{ background: c.color }} />
                  <span className="cat-name">{c.name}</span>
                  <span className="nav-count">{info?.count ?? 0}</span>
                </button>
                <button className="cat-del" title={`Remover ${c.name}`} onClick={() => setPendingDeleteCategory(c.id)}>
                  <IconFolder />
                </button>
              </div>
            )
          })}
        </div>

        <div className="add-cat">
          <div className="input-affix">
            <span className="input-affix-icon"><IconPlus /></span>
            <input
              className="input"
              placeholder="Nova categoria…"
              value={newCatName}
              onChange={(e) => setNewCatName(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && addCategory()}
            />
          </div>
        </div>

        <div className="sidebar-foot">
          <div className="foot-row">
            <span className={`save-dot ${dirty ? 'dirty' : ''} ${saving ? 'saving' : ''}`} />
            <span className="muted small">{saving ? 'Salvando…' : dirty ? 'Salvando…' : 'Tudo salvo'}</span>
          </div>
          <div className="foot-row" title="Bloqueio automático">
            <IconLock />
            <span className="mono small">{formatCountdown(autolockRemaining)}</span>
          </div>
        </div>

        <div className="sidebar-actions">
          <button className="btn btn-ghost" onClick={() => setSettingsOpen(true)}>
            <IconSettings />
            Configurações
          </button>
          <button className="btn btn-ghost" onClick={() => lock()}>
            <IconLogout />
            Bloquear
          </button>
        </div>
      </aside>

      <main className="main">
        <header className="main-top">
          <div className="main-title">
            <h2>{currentTitle}</h2>
            <span className="muted small">
              {view.type === 'health'
                ? `${healthIssues} ${healthIssues === 1 ? 'problema' : 'problemas'} · ${entries.length} senhas`
                : `${visible.items.length} ${visible.items.length === 1 ? 'item' : 'itens'}`}
            </span>
          </div>

          {view.type !== 'health' && (
            <div className="main-actions">
              <div className="search">
                <span className="search-icon"><IconSearch /></span>
                <input
                  className="input"
                  placeholder="Buscar no cofre…"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  spellCheck={false}
                />
                {query && (
                  <button className="search-clear" onClick={() => setQuery('')} aria-label="Limpar busca">
                    ×
                  </button>
                )}
              </div>
              <button className="btn" onClick={() => setGeneratorOpen(true)} title="Gerar senha forte">
                <IconDice />
                Gerar
              </button>
              <div className="add-menu">
                <button className="btn btn-primary" onClick={() => setItemModal({ kind: 'password', initial: null })}>
                  <IconPlus />
                  Nova senha
                </button>
              </div>
            </div>
          )}
        </header>

        <div className="list">
          {view.type === 'health' ? (
            <HealthView onEdit={(entry) => setItemModal({ kind: 'password', initial: entry })} />
          ) : visible.items.length === 0 ? (
            <div className="empty-state card">
              <span className="empty-icon">
                <IconSearch />
              </span>
              <p className="empty-title">{query ? 'Nenhum resultado' : view.type === 'notes' ? 'Nenhuma nota ainda' : 'Nenhuma senha ainda'}</p>
              <p className="faint">{query ? 'Tente outra busca ou limpe os filtros.' : 'Clique em "Nova senha" para começar a proteger suas contas.'}</p>
              {!query && view.type !== 'notes' && (
                <button className="btn btn-primary" onClick={() => setItemModal({ kind: 'password', initial: null })}>
                  <IconPlus />
                  Adicionar primeira senha
                </button>
              )}
              {!query && view.type === 'notes' && (
                <button className="btn btn-primary" onClick={() => setItemModal({ kind: 'note', initial: null })}>
                  <IconPlus />
                  Criar nota
                </button>
              )}
            </div>
          ) : (
            visible.items.map((entry) => (
              <EntryCard
                key={entry.id}
                entry={entry}
                color={entry.categoryId ? categoryById.get(entry.categoryId)?.color : undefined}
                isNote={view.type === 'notes'}
                onEdit={() => setItemModal({ kind: view.type === 'notes' ? 'note' : 'password', initial: entry })}
                onDelete={() => setPendingDelete(entry)}
              />
            ))
          )}
        </div>
      </main>

      {itemModal && (
        <ItemModal kind={itemModal.kind} initial={itemModal.initial ?? null} onClose={() => setItemModal(null)} />
      )}
      {generatorOpen && <GeneratorModal onClose={() => setGeneratorOpen(false)} />}
      {settingsOpen && <SettingsModal onClose={() => setSettingsOpen(false)} />}

      {pendingDelete && (
        <ConfirmDialog
          title="Excluir item"
          message={`Excluir "${pendingDelete.name || 'este item'}"? Esta ação não pode ser desfeita.`}
          confirmLabel="Excluir"
          danger
          onConfirm={() => deleteEntry(pendingDelete, view.type === 'notes')}
          onCancel={() => setPendingDelete(null)}
        />
      )}

      {pendingDeleteCategory && (
        <ConfirmDialog
          title="Remover categoria"
          message={`As senhas da categoria "${categoryById.get(pendingDeleteCategory)?.name ?? ''}" não serão apagadas, apenas ficarão sem categoria.`}
          confirmLabel="Remover"
          danger
          onConfirm={() => deleteCategory(pendingDeleteCategory)}
          onCancel={() => setPendingDeleteCategory(null)}
        />
      )}
    </div>
  )
}
