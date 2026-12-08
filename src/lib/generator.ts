const AMBIGUOUS = new Set(['0', 'O', 'o', '1', 'l', 'I', '|'])

export interface GeneratorOptions {
  length: number
  lowercase: boolean
  uppercase: boolean
  digits: boolean
  symbols: boolean
  excludeAmbiguous: boolean
  custom?: string
}

const DEFAULT_SYMBOLS = '!@#$%^&*()_+-=[]{};:,.<>?'
const CHAR_SETS: Record<string, string> = {
  lowercase: 'abcdefghijklmnopqrstuvwxyz',
  uppercase: 'ABCDEFGHIJKLMNOPQRSTUVWXYZ',
  digits: '0123456789',
  symbols: DEFAULT_SYMBOLS,
}

function shuffle<T>(arr: T[]): T[] {
  const out = arr.slice()
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

function secureRandomInt(max: number): number {
  if (max <= 0) return 0
  const limit = 4294967296 - (4294967296 % max)
  const buf = new Uint32Array(1)
  let value = 0
  do {
    crypto.getRandomValues(buf)
    value = buf[0]
  } while (value >= limit)
  return value % max
}

export function generatePassword(opts: GeneratorOptions): string {
  const selected = opts.custom
    ? Array.from(new Set(opts.custom))
    : [
        ...(opts.lowercase ? CHAR_SETS.lowercase : []),
        ...(opts.uppercase ? CHAR_SETS.uppercase : []),
        ...(opts.digits ? CHAR_SETS.digits : []),
        ...(opts.symbols ? CHAR_SETS.symbols : []),
      ]
  if (selected.length === 0) return ''

  const chars = opts.excludeAmbiguous ? selected.filter((c) => !AMBIGUOUS.has(c)) : selected
  const usable = chars.length > 0 ? chars : selected
  const length = Math.max(opts.length, 1)

  const charsArr: string[] = []
  for (let i = 0; i < length; i++) charsArr.push(usable[secureRandomInt(usable.length)])

  if (!opts.custom) {
    const present: Array<[string, boolean]> = [
      [CHAR_SETS.lowercase, opts.lowercase],
      [CHAR_SETS.uppercase, opts.uppercase],
      [CHAR_SETS.digits, opts.digits],
      [CHAR_SETS.symbols, opts.symbols],
    ]
    for (const [set, enabled] of present) {
      if (!enabled) continue
      const pool = opts.excludeAmbiguous ? set.split('').filter((c) => !AMBIGUOUS.has(c)) : set.split('')
      if (pool.length > 0 && charsArr.length > 0) {
        const idx = secureRandomInt(charsArr.length)
        charsArr[idx] = pool[secureRandomInt(pool.length)]
      }
    }
  }

  return shuffle(charsArr).join('')
}

export interface StrengthResult {
  score: 0 | 1 | 2 | 3 | 4
  label: string
  bits: number
  crackTime: string
}

const POOLS = {
  lower: 26,
  upper: 26,
  digit: 10,
  symbol: 32,
  space: 1,
}

export function measureStrength(password: string): StrengthResult {
  const has = {
    lower: /[a-z]/.test(password),
    upper: /[A-Z]/.test(password),
    digit: /\d/.test(password),
    symbol: /[^a-zA-Z0-9\s]/.test(password),
    space: /\s/.test(password),
  }
  const pool = Object.entries(has).reduce((sum, [key, on]) => sum + (on ? POOLS[key as keyof typeof POOLS] : 0), 0)
  const effectiveLength = pool > 0 ? password.length : 0
  const bits = effectiveLength * Math.log2(pool)

  let score: 0 | 1 | 2 | 3 | 4
  if (password.length === 0) score = 0
  else if (bits < 28) score = 1
  else if (bits < 45) score = 2
  else if (bits < 68) score = 3
  else score = 4

  const seconds = Math.pow(2, bits) / 1e9
  const crackTime = formatSeconds(seconds)
  const labels = ['', 'Muito fraca', 'Fraca', 'Razoável', 'Forte', 'Excelente'] as const

  return { score, label: labels[score], bits: Math.round(bits), crackTime }
}

function formatSeconds(s: number): string {
  if (!isFinite(s) || s <= 0) return '—'
  const units: Array<[number, string]> = [
    [31557600, 'anos'],
    [86400, 'dias'],
    [3600, 'horas'],
    [60, 'minutos'],
    [1, 'segundos'],
  ]
  for (const [div, label] of units) {
    if (s >= div) {
      const v = s / div
      return `${v >= 100 ? Math.round(v).toLocaleString('pt-BR') : v.toFixed(1)} ${label}`
    }
  }
  return 'instantâneo'
}
