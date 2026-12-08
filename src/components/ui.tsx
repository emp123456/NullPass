import { useState, type ReactNode } from 'react'
import { measureStrength } from '../lib/generator'
import { IconEye, IconEyeOff } from './Icons'

interface PasswordInputProps {
  value: string
  onChange: (v: string) => void
  placeholder?: string
  autoFocus?: boolean
  onEnter?: () => void
  mono?: boolean
  ariaLabel?: string
}

export function PasswordInput({ value, onChange, placeholder, autoFocus, onEnter, mono, ariaLabel }: PasswordInputProps) {
  const [show, setShow] = useState(false)
  return (
    <div className="pw-wrap">
      <input
        className={`input ${mono ? 'mono' : ''}`}
        type={show ? 'text' : 'password'}
        value={value}
        placeholder={placeholder}
        autoFocus={autoFocus}
        aria-label={ariaLabel}
        autoComplete="off"
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && onEnter) onEnter()
        }}
      />
      <button
        type="button"
        className="pw-toggle"
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => setShow((s) => !s)}
        aria-label={show ? 'Ocultar senha' : 'Mostrar senha'}
        tabIndex={-1}
      >
        {show ? <IconEyeOff /> : <IconEye />}
      </button>
    </div>
  )
}

export function StrengthBar({ password }: { password: string }) {
  const strength = measureStrength(password)
  const colors = ['', '#f87171', '#fbbf24', '#a78bfa', '#4ade80', '#4ade80']
  const width = strength.score === 0 ? 0 : strength.score * 25
  return (
    <div className="strength">
      <div className="strength-track">
        <div
          className="strength-fill"
          style={{ width: `${width}%`, background: colors[strength.score] }}
        />
      </div>
      <span className="strength-label" style={{ color: colors[strength.score] }}>
        {strength.score === 0 ? '—' : `${strength.label} · ${strength.bits} bits`}
      </span>
    </div>
  )
}

interface ToggleProps {
  checked: boolean
  onChange: (v: boolean) => void
  label: string
  description?: string
  disabled?: boolean
}

export function Toggle({ checked, onChange, label, description, disabled }: ToggleProps) {
  return (
    <button
      type="button"
      className={`toggle ${checked ? 'on' : ''}`}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      role="switch"
      aria-checked={checked}
    >
      <span className="toggle-body">
        <span className="toggle-label">{label}</span>
        {description && <span className="toggle-desc">{description}</span>}
      </span>
      <span className="toggle-switch">
        <span className="toggle-knob" />
      </span>
    </button>
  )
}

interface FieldProps {
  label: string
  children: ReactNode
  hint?: string
}

export function Field({ label, children, hint }: FieldProps) {
  return (
    <div className="field">
      <label>{label}</label>
      {children}
      {hint && <span className="field-hint">{hint}</span>}
    </div>
  )
}

interface SelectProps {
  value: string
  onChange: (v: string) => void
  options: Array<{ value: string; label: string }>
}

export function Select({ value, onChange, options }: SelectProps) {
  return (
    <div className="select-wrap">
      <select className="select" value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </div>
  )
}

export function Dot({ color }: { color: string }) {
  return <span className="dot" style={{ background: color }} />
}
