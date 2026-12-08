import { useMemo, useState } from 'react'
import { generatePassword, measureStrength } from '../lib/generator'
import { copySecret, CLIPBOARD_CLEAR_SECONDS } from '../lib/clipboard'
import { IconCopy, IconDice, IconRefresh, IconX } from './Icons'

interface GeneratorModalProps {
  onPick?: (password: string) => void
  onClose: () => void
}

const CHARSET_PRESETS = [
  { label: 'Segura', charset: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()-_=+' },
  { label: 'PIN', charset: '0123456789' },
  { label: 'Alfanumérica', charset: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789' },
  { label: 'Frase', charset: 'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!@#$%^&*()-_=+ ' },
]

export function GeneratorModal({ onPick, onClose }: GeneratorModalProps) {
  const [length, setLength] = useState(20)
  const [lowercase, setLowercase] = useState(true)
  const [uppercase, setUppercase] = useState(true)
  const [digits, setDigits] = useState(true)
  const [symbols, setSymbols] = useState(true)
  const [excludeAmbiguous, setExcludeAmbiguous] = useState(true)
  const [preset, setPreset] = useState<string>('')
  const [nonce, setNonce] = useState(0)

  const password = useMemo(
    () =>
      generatePassword({
        length,
        lowercase,
        uppercase,
        digits,
        symbols,
        excludeAmbiguous,
        custom: preset,
      }),
    [length, lowercase, uppercase, digits, symbols, excludeAmbiguous, preset, nonce],
  )

  const strength = measureStrength(password)
  const strengthColors = ['', '#f87171', '#fbbf24', '#a78bfa', '#4ade80', '#4ade80']

  const applyPreset = (charset: string) => {
    setPreset(charset)
    setLowercase(true)
    setUppercase(true)
    setDigits(true)
    setSymbols(charset.includes('!'))
  }

  const [copied, setCopied] = useState(false)

  const copy = async () => {
    const ok = await copySecret(password)
    if (ok) {
      setCopied(true)
      setTimeout(() => setCopied(false), 1500)
    }
  }

  return (
    <div className="overlay" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="modal modal-gen" role="dialog" aria-modal="true">
        <div className="modal-header">
          <div className="modal-title-row">
            <span className="kind-badge accent"><IconDice /></span>
            <div>
              <h3 className="modal-title">Gerador de senhas</h3>
              <p className="modal-sub">Criptograficamente aleatório via crypto.getRandomValues</p>
            </div>
          </div>
          <button className="btn btn-ghost btn-icon" onClick={onClose} aria-label="Fechar">
            <IconX />
          </button>
        </div>

        <div className="modal-body">
          <div className="gen-output">
            <span className="gen-password mono">{password}</span>
            <button className="btn btn-ghost btn-icon" onClick={copy} title={copied ? 'Copiado — clipboard será apagado em segundos' : 'Copiar'}>
              {copied ? <span className="copied-ok">✓</span> : <IconCopy />}
            </button>
            <button className="btn btn-ghost btn-icon" onClick={() => setNonce((n) => n + 1)} title="Gerar novamente">
              <IconRefresh />
            </button>
          </div>
          <p className="gen-clip-note faint">{copied ? `Senha copiada — clipboard será apagado em ${CLIPBOARD_CLEAR_SECONDS}s.` : 'Ao copiar, o clipboard é limpo automaticamente após a cópia.'}</p>

          <div className="gen-strength" style={{ color: strengthColors[strength.score] }}>
            <div className="gen-strength-track">
              <div className="gen-strength-fill" style={{ width: `${strength.score * 25}%`, background: strengthColors[strength.score] }} />
            </div>
            <span>
              {strength.label} · {strength.bits} bits · quebra estimada em {strength.crackTime}
            </span>
          </div>

          <div className="gen-section">
            <div className="gen-section-head">
              <label>Tamanho</label>
              <span className="gen-length mono">{length}</span>
            </div>
            <input
              className="range"
              type="range"
              min={8}
              max={64}
              value={length}
              onChange={(e) => setLength(Number(e.target.value))}
            />
          </div>

          <div className="gen-section">
            <div className="gen-section-head">
              <label>Conjunto de caracteres</label>
            </div>
            <div className="chip-row">
              {CHARSET_PRESETS.map((p) => (
                <button key={p.label} className={`chip ${preset === p.charset ? 'active' : ''}`} onClick={() => applyPreset(p.charset)}>
                  {p.label}
                </button>
              ))}
              <button className={`chip ${preset === '' ? 'active' : ''}`} onClick={() => setPreset('')}>
                Personalizada
              </button>
            </div>
            {preset ? (
              <input className="input mono gen-custom" value={preset} onChange={(e) => setPreset(e.target.value)} />
            ) : (
              <div className="gen-opts">
                <label className="gen-opt"><input type="checkbox" checked={lowercase} onChange={(e) => setLowercase(e.target.checked)} /> minúsculas (a-z)</label>
                <label className="gen-opt"><input type="checkbox" checked={uppercase} onChange={(e) => setUppercase(e.target.checked)} /> maiúsculas (A-Z)</label>
                <label className="gen-opt"><input type="checkbox" checked={digits} onChange={(e) => setDigits(e.target.checked)} /> números (0-9)</label>
                <label className="gen-opt"><input type="checkbox" checked={symbols} onChange={(e) => setSymbols(e.target.checked)} /> símbolos (!@#$)</label>
                <label className="gen-opt"><input type="checkbox" checked={excludeAmbiguous} onChange={(e) => setExcludeAmbiguous(e.target.checked)} /> evitar ambíguos (0O1lI|)</label>
              </div>
            )}
          </div>
        </div>

        <div className="modal-footer">
          <button className="btn" onClick={onClose}>Cancelar</button>
          {onPick && (
            <button className="btn btn-primary" onClick={() => onPick(password)}>
              Usar esta senha
            </button>
          )}
        </div>
      </div>
    </div>
  )
}
