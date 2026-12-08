import { useMemo, useState } from 'react'
import { useNullPass } from '../ctx'
import type { VaultEntry } from '../types'
import { measureStrength } from '../lib/generator'
import { copySecret, CLIPBOARD_CLEAR_SECONDS } from '../lib/clipboard'
import { IconCopy, IconEye, IconEyeOff, IconShield, IconShieldX, IconUser } from './Icons'

interface HealthViewProps {
  onEdit: (entry: VaultEntry) => void
}

interface DuplicateGroup {
  password: string
  entries: VaultEntry[]
}

interface BucketEntry {
  entry: VaultEntry
  label: string
  bits: number
}

export function HealthView({ onEdit }: HealthViewProps) {
  const { vault, toast } = useNullPass()
  const entries = vault.entries
  const [revealed, setRevealed] = useState<Record<string, boolean>>({})

  const report = useMemo(() => {
    const withPw = entries.filter((e) => e.password.length > 0)
    const noPassword = entries.filter((e) => e.password.length === 0)

    const weak: BucketEntry[] = []
    const medium: BucketEntry[] = []
    const strong: BucketEntry[] = []
    for (const e of withPw) {
      const r = measureStrength(e.password)
      if (r.score <= 2) weak.push({ entry: e, label: r.label, bits: r.bits })
      else if (r.score === 3) medium.push({ entry: e, label: r.label, bits: r.bits })
      else strong.push({ entry: e, label: r.label, bits: r.bits })
    }

    const byPw = new Map<string, VaultEntry[]>()
    for (const e of withPw) {
      const arr = byPw.get(e.password) ?? []
      arr.push(e)
      byPw.set(e.password, arr)
    }
    const reused: DuplicateGroup[] = [...byPw.entries()]
      .filter(([, arr]) => arr.length > 1)
      .map(([password, list]) => ({ password, entries: list }))
      .sort((a, b) => b.entries.length - a.entries.length)

    const reusedTotal = reused.reduce((sum, g) => sum + g.entries.length, 0)
    const total = entries.length
    const score = total === 0 ? 0 : Math.round(((strong.length + medium.length * 0.5) / total) * 100)

    return { weak, medium, strong, reused, reusedTotal, noPassword, total, score }
  }, [entries])

  const copyValue = async (text: string, label: string) => {
    const ok = await copySecret(text)
    toast(ok ? `${label} copiado — clipboard será apagado em ${CLIPBOARD_CLEAR_SECONDS}s.` : 'Não foi possível copiar.', ok ? 'success' : 'error')
  }

  const toggleReveal = (key: string) => setRevealed((s) => ({ ...s, [key]: !s[key] }))

  const issueCount = report.weak.length + report.reusedTotal + report.noPassword.length

  const renderRow = (b: BucketEntry) => (
    <div className="health-row" key={b.entry.id}>
      <button className="health-entry-name" onClick={() => onEdit(b.entry)}>
        {b.entry.name || 'Sem nome'}
        {b.entry.username && <span className="faint small">{b.entry.username}</span>}
      </button>
      <span className="health-strength">{b.label}</span>
      <span className="mono faint small">{b.bits} bits</span>
    </div>
  )

  return (
    <div className="health">
      <div className="health-stats">
        <div className="stat-card score">
          <span className="stat-value">{report.total === 0 ? '—' : `${report.score}%`}</span>
          <span className="stat-label">Saúde do cofre</span>
        </div>
        <div className="stat-card">
          <span className="stat-value">{report.total}</span>
          <span className="stat-label">Senhas</span>
        </div>
        <div className="stat-card good">
          <span className="stat-value">{report.strong.length}</span>
          <span className="stat-label">Fortes</span>
        </div>
        <div className="stat-card warn">
          <span className="stat-value">{report.medium.length}</span>
          <span className="stat-label">Médias</span>
        </div>
        <div className="stat-card bad">
          <span className="stat-value">{report.weak.length}</span>
          <span className="stat-label">Fracas</span>
        </div>
        <div className="stat-card dup">
          <span className="stat-value">{report.reusedTotal}</span>
          <span className="stat-label">Reutilizadas</span>
        </div>
      </div>

      <p className="health-hint faint">
        {issueCount === 0
          ? 'Cofre em ótimo estado: nenhuma senha fraca, reutilizada ou vazia.'
          : `Foram encontrados ${issueCount} ${issueCount === 1 ? 'problema' : 'problemas'}. Revisar itens abaixo ajuda a proteger suas contas.`}
      </p>

      {report.reused.length > 0 && (
        <section className="health-section">
          <div className="health-section-title">
            <IconShieldX />
            <span>Senhas reutilizadas</span>
            <span className="count-badge">{report.reused.length} grupo{report.reused.length > 1 ? 's' : ''}</span>
          </div>
          <div className="card">
            {report.reused.map((g) => {
              const open = revealed[g.password]
              return (
                <div className="health-dup" key={g.password}>
                  <div className="health-dup-top">
                    <button className="btn btn-ghost btn-icon" title={open ? 'Ocultar senha' : 'Mostrar senha'} onClick={() => toggleReveal(g.password)}>
                      {open ? <IconEyeOff /> : <IconEye />}
                    </button>
                    <span className={`mono dup-pw ${open ? '' : 'masked'}`}>{open ? g.password : '••••••••••'}</span>
                    <span className="faint small">usada em {g.entries.length} {g.entries.length === 1 ? 'item' : 'itens'}</span>
                    <button
                      className="btn btn-ghost btn-icon"
                      title="Copiar senha"
                      onClick={() => copyValue(g.password, 'Senha')}
                    >
                      <IconCopy />
                    </button>
                  </div>
                  <div className="health-dup-items">
                    {g.entries.map((e) => (
                      <button className="chip" key={e.id} onClick={() => onEdit(e)} title="Abrir item">
                        {e.name || 'Sem nome'}
                      </button>
                    ))}
                  </div>
                </div>
              )
            })}
          </div>
        </section>
      )}

      {report.weak.length > 0 && (
        <section className="health-section">
          <div className="health-section-title">
            <IconShieldX />
            <span>Senhas fracas</span>
            <span className="count-badge">{report.weak.length}</span>
          </div>
          <div className="card">{report.weak.map(renderRow)}</div>
        </section>
      )}

      {report.medium.length > 0 && (
        <section className="health-section">
          <div className="health-section-title">
            <IconShield />
            <span>Senhas médias</span>
            <span className="count-badge">{report.medium.length}</span>
          </div>
          <div className="card">{report.medium.map(renderRow)}</div>
        </section>
      )}

      {report.noPassword.length > 0 && (
        <section className="health-section">
          <div className="health-section-title">
            <IconShield />
            <span>Sem senha definida</span>
            <span className="count-badge">{report.noPassword.length}</span>
          </div>
          <div className="card">
            {report.noPassword.map((e) => (
              <div className="health-row" key={e.id}>
                <button className="health-entry-name" onClick={() => onEdit(e)}>
                  {e.name || 'Sem nome'}
                  {e.username && (
                    <span className="faint small">
                      <IconUser />
                      {e.username}
                    </span>
                  )}
                </button>
                <span className="health-strength muted">vazia</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
