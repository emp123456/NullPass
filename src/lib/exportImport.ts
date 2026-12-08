import type { VaultData } from '../types'

export interface ExportItem {
  tipo: string
  nome: string
  usuario: string
  senha: string
  url: string
  categoria: string
  notas: string
}

export function buildExportRows(vault: VaultData): ExportItem[] {
  const catName = new Map<string, string>()
  for (const c of vault.categories) catName.set(c.id, c.name)

  const rows: ExportItem[] = []
  for (const e of vault.entries) {
    rows.push({
      tipo: 'senha',
      nome: e.name,
      usuario: e.username,
      senha: e.password,
      url: e.url,
      categoria: e.categoryId ? catName.get(e.categoryId) ?? '' : '',
      notas: e.notes,
    })
  }
  for (const n of vault.notes) {
    rows.push({ tipo: 'nota', nome: n.name, usuario: '', senha: '', url: '', categoria: '', notas: n.notes })
  }
  return rows
}

export function exportToJson(vault: VaultData): string {
  const payload = {
    app: 'NullPass',
    version: 1,
    exportedAt: new Date().toISOString(),
    items: buildExportRows(vault),
  }
  return JSON.stringify(payload, null, 2)
}

export function exportToCsv(vault: VaultData): string {
  const rows = buildExportRows(vault)
  const header = ['tipo', 'nome', 'usuario', 'senha', 'url', 'categoria', 'notas']
  const esc = (v: string) => `"${String(v).replace(/"/g, '""')}"`
  const lines = [header.map((h) => esc(h)).join(',')]
  for (const r of rows) {
    lines.push([r.tipo, r.nome, r.usuario, r.senha, r.url, r.categoria, r.notas].map(esc).join(','))
  }
  return lines.join('\r\n')
}

export function downloadText(filename: string, content: string, mime = 'application/octet-stream'): void {
  const blob = new Blob([content], { type: mime })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

export function parseJsonImport(text: string): ExportItem[] {
  const parsed = JSON.parse(text) as { items?: ExportItem[]; app?: string; version?: number }
  const items = Array.isArray(parsed?.items) ? parsed.items : (parsed as unknown as ExportItem[])
  if (!Array.isArray(items)) throw new Error('Arquivo JSON inválido.')
  return items
}

const FIELD_ALIASES: Record<string, string[]> = {
  tipo: ['tipo', 'type'],
  nome: ['nome', 'name', 'title', 'titulo', 'título', 'account'],
  usuario: ['usuario', 'user', 'username', 'login', 'login name', 'user name'],
  senha: ['senha', 'password', 'pass', 'senha (base64)', 'password (base64)'],
  url: ['url', 'website', 'web site', 'site'],
  categoria: ['categoria', 'group', 'grupo'],
  notas: ['notas', 'notes', 'comment', 'comments', 'comentario', 'comentários', 'description', 'descricao', 'descrição'],
}

function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/\s+/g, ' ')
}

function resolveColumn(header: string[]): Record<string, number> {
  const out: Record<string, number> = {}
  for (const [field, aliases] of Object.entries(FIELD_ALIASES)) {
    out[field] = header.findIndex((h) => aliases.includes(h))
  }
  return out
}

export function parseCsvImport(text: string): ExportItem[] {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1)
  const delim = detectDelimiter(text)
  const rows = parseCsvRows(text, delim)
  if (rows.length < 2) throw new Error('Arquivo CSV vazio ou inválido.')
  const header = rows[0].map(normalizeHeader)
  const idx = resolveColumn(header)
  if (idx.nome === -1) throw new Error('Coluna obrigatória ausente no CSV: "nome" (ou "Title").')
  const cell = (cells: string[], field: string): string => {
    const i = idx[field]
    return i !== -1 && i < cells.length ? (cells[i] ?? '') : ''
  }
  return rows.slice(1).map((cells) => ({
    tipo: cell(cells, 'tipo') || 'senha',
    nome: cell(cells, 'nome') || '',
    usuario: cell(cells, 'usuario'),
    senha: cell(cells, 'senha'),
    url: cell(cells, 'url'),
    categoria: cell(cells, 'categoria'),
    notas: cell(cells, 'notas'),
  })).filter((r) => r.nome || r.senha || r.usuario || r.url)
}

function detectDelimiter(text: string): string {
  const firstLine = text.split(/\r?\n/)[0] ?? ''
  let inQuotes = false
  let commas = 0
  let semicolons = 0
  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i]
    if (ch === '"') inQuotes = !inQuotes
    else if (!inQuotes && ch === ',') commas++
    else if (!inQuotes && ch === ';') semicolons++
  }
  return semicolons > commas ? ';' : ','
}

function parseCsvRows(text: string, delim = ','): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"'
          i++
        } else {
          inQuotes = false
        }
      } else {
        cell += ch
      }
    } else if (ch === '"') {
      inQuotes = true
    } else if (ch === delim) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n') {
      row.push(cell)
      rows.push(row)
      row = []
      cell = ''
    } else if (ch === '\r') {
    } else {
      cell += ch
    }
  }
  row.push(cell)
  rows.push(row)
  return rows
}
