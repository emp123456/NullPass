const { app, BrowserWindow, ipcMain, shell, dialog, powerMonitor, session, nativeImage, clipboard } = require('electron')
const { createServer } = require('node:http')
const { createServer: netServer } = require('node:net')
const { readFile, writeFile, mkdir, rm, rename } = require('node:fs/promises')
const { existsSync, readFileSync } = require('node:fs')
const { randomBytes } = require('node:crypto')
const { join, dirname, extname, basename } = require('node:path')

const DEBUG = process.env.NULLPASS_DEBUG === '1'

const ROOT = join(__dirname, '..')
const DIST = join(ROOT, 'dist')
let APP_VERSION = '0.1.0'
try {
  APP_VERSION = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf-8')).version || APP_VERSION
} catch {}

const vaultDir = process.env.NULLPASS_HOME || join(app.getPath('home'), '.nullpass')
const vaultPath = join(vaultDir, 'vault.np')

const iconPath = join(__dirname, 'assets', 'nullpass.png')
const ICON = existsSync(iconPath) ? nativeImage.createFromPath(iconPath) : null

let mainWindow = null
let quitting = false
let dialogCount = 0

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
  // Segunda instância: sai imediatamente sem iniciar servidor/janela.
  // O evento 'second-instance' na instância primária traz a janela à frente.
  setTimeout(() => process.exit(0), 500)
} else {
  app.on('second-instance', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      if (mainWindow.isMinimized()) mainWindow.restore()
      mainWindow.show()
      mainWindow.moveTop?.()
      mainWindow.focus()
    }
  })
}

if (process.platform === 'win32') app.setAppUserModelId('com.nullpass.desktop')
app.setName('NullPass')
// Evita travamentos/lentidão em /dev/shm pequeno no Linux (Chromium).
app.commandLine.appendSwitch('disable-dev-shm-usage')
// Estabilidade: desativa aceleração por hardware para evitar o loop
// "GPU process launch failed: error_code=1002" visto em launcher.log
// (principalmente em HDDs lentos após dias sem uso / após suspensão).
// Para um app 2D como este o impacto visual é imperceptível e a
// abertura fica consistentemente rápida. Pode ser reativado definindo
// NULLPASS_GPU=1 no ambiente, se o usuário preferir GPU.
if (process.env.NULLPASS_GPU !== '1') {
  app.disableHardwareAcceleration()
}

const CSP = "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'"

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.webp': 'image/webp',
  '.map': 'application/json',
}

function send(res, code, body, type = 'text/plain; charset=utf-8') {
  res.writeHead(code, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff' })
  res.end(body)
}

// Servidor estático local apenas para exibir a UI (sem API, sem token, sem segredos).
function startStaticServer() {
  const server = createServer(async (req, res) => {
    res.setHeader('Content-Security-Policy', CSP)
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Referrer-Policy', 'no-referrer')
    res.setHeader('X-Frame-Options', 'DENY')
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')

    const url = new URL(req.url, 'http://localhost')
    let pathname = decodeURIComponent(url.pathname)
    if (pathname === '/') pathname = '/index.html'
    const file = join(DIST, pathname)
    if (!file.startsWith(DIST)) return send(res, 403, 'Forbidden')
    try {
      const data = await readFile(file)
      const ext = extname(file)
      res.writeHead(200, {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': ext === '.html' ? 'no-store' : 'no-cache',
      })
      res.end(data)
    } catch (err) {
      if (err.code === 'ENOENT') send(res, 404, 'Not found')
      else send(res, 500, 'Erro interno')
    }
  })
  return new Promise((resolve, reject) => {
    server.on('error', reject)
    server.listen(0, '127.0.0.1', () => resolve(server.address().port))
  })
}

async function readVaultFile() {
  try {
    return await readFile(vaultPath, 'utf-8')
  } catch (err) {
    if (err.code === 'ENOENT') return null
    throw err
  }
}

async function writeVaultFile(content) {
  await mkdir(vaultDir, { recursive: true })
  const tmp = `${vaultPath}.${randomBytes(6).toString('hex')}.tmp`
  await writeFile(tmp, content, 'utf-8')
  await rename(tmp, vaultPath)
  await notifyNullGuard()
}

async function wipeVaultFile() {
  if (existsSync(vaultPath)) await rm(vaultPath)
  await notifyNullGuard()
}

// ── Integração com o NullGuard (aprovação silenciosa do ecossistema) ──
// Ao salvar/remover o cofre, avisa o monitor por um arquivo-marcador em
// <data_dir>/peers/ — mudança legítima não vira alerta falso. Best-effort.
const nullguardDataDir = process.env.NULLGUARD_DATA_DIR || join(app.getPath('home'), '.nullguard')
async function notifyNullGuard() {
  try {
    if (!existsSync(nullguardDataDir)) return
    const peersDir = join(nullguardDataDir, 'peers')
    await mkdir(peersDir, { recursive: true })
    const ts_ns = Date.now() * 1e6
    const notice = { v: 1, app: 'nullpass', action: 'changed', paths: [vaultPath], ts_ns }
    await writeFile(join(peersDir, `nullpass-changed-${ts_ns}.json`), JSON.stringify(notice), 'utf-8')
  } catch {
  }
}

// ── Limitação de tentativas no login mestre (anti força bruta) ──
// Persiste { failures, lockedUntil } em <vaultDir>/auth.json; a política
// (backoff exponencial + lockout) vive no renderer (src/lib/bruteforce.ts).
const authPath = join(vaultDir, 'auth.json')
async function readAuth() {
  try {
    return JSON.parse(await readFile(authPath, 'utf-8'))
  } catch {
    return null
  }
}
async function writeAuth(state) {
  await mkdir(vaultDir, { recursive: true })
  const tmp = `${authPath}.${randomBytes(6).toString('hex')}.tmp`
  await writeFile(tmp, JSON.stringify(state), 'utf-8')
  await rename(tmp, authPath)
}

ipcMain.handle('native:minimize', () => mainWindow?.minimize())
ipcMain.handle('native:toggle-maximize', () => {
  if (!mainWindow) return
  if (mainWindow.isMaximized()) mainWindow.unmaximize()
  else mainWindow.maximize()
})
ipcMain.handle('native:close', () => app.quit())
ipcMain.handle('native:is-maximized', () => mainWindow?.isMaximized() ?? false)
ipcMain.handle('native:platform', () => process.platform)
ipcMain.handle('native:vault-load', () => readVaultFile())
ipcMain.handle('native:vault-save', (_e, content) => {
  if (typeof content !== 'string' || content.length === 0 || content.length > 50_000_000) {
    throw new Error('Payload inválido.')
  }
  return writeVaultFile(content)
})
ipcMain.handle('native:vault-wipe', () => wipeVaultFile())
ipcMain.handle('native:auth-state', () => readAuth())
ipcMain.handle('native:auth-set-state', (_e, state) => {
  if (!state || typeof state !== 'object') throw new Error('Estado inválido.')
  return writeAuth({ failures: Number(state.failures) || 0, lockedUntil: Number(state.lockedUntil) || 0 })
})
ipcMain.handle('native:auth-reset', () => writeAuth({ failures: 0, lockedUntil: 0 }))
ipcMain.handle('native:info', () => ({ name: 'NullPass', version: APP_VERSION, vaultPath, local: true }))
ipcMain.handle('native:pick-file', async (_e, accept) => {
  dialogCount++
  try {
    const extList = String(accept || '')
      .split(',')
      .map((s) => s.trim().replace(/^\./, ''))
      .filter((s) => /^[a-zA-Z0-9]+$/.test(s))
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Escolher arquivo',
      properties: ['openFile'],
      filters: extList.length ? [{ name: 'Arquivos', extensions: extList }] : [],
    })
    if (result.canceled || !result.filePaths[0]) return null
    const filePath = result.filePaths[0]
    const buffer = await readFile(filePath)
    const text = buffer.toString('utf-8')
    return { name: basename(filePath), text }
  } finally {
    dialogCount--
  }
})

// Clipboard: a cópia e a limpeza acontecem aqui no processo principal porque o
// `navigator.clipboard` do renderer (Chromium) exige a janela focada — exatamente
// o que não acontece quando o usuário copia a senha e cola em outro app. O módulo
// nativo `clipboard` funciona sem foco.
const CLIPBOARD_CLEAR_MS = 30_000

let clipboardPending = null // { text, timer }

function scheduleClipboardClear(text) {
  if (clipboardPending) clearTimeout(clipboardPending.timer)
  clipboardPending = {
    text,
    timer: setTimeout(() => {
      const pending = clipboardPending
      clipboardPending = null
      if (!pending) return
      try {
        // Só apaga se o conteúdo ainda for o que copiamos — não sobrescreve algo
        // que o usuário tenha copiado por cima depois. Se a leitura falhar, apaga
        // mesmo assim (errar para o seguro: é uma senha).
        let same = false
        try {
          same = clipboard.readText() === pending.text
        } catch {
          same = true
        }
        if (same) clipboard.clear()
      } catch (err) {
        console.error('[NullPass clipboard]', err?.message ?? err)
      }
    }, CLIPBOARD_CLEAR_MS),
  }
}

ipcMain.handle('native:clipboard-copy', (_e, text) => {
  if (typeof text !== 'string' || text.length === 0 || text.length > 1_000_000) return false
  try {
    clipboard.writeText(text)
    scheduleClipboardClear(text)
    return true
  } catch (err) {
    console.error('[NullPass clipboard]', err?.message ?? err)
    return false
  }
})

ipcMain.handle('native:clipboard-clear', () => {
  if (clipboardPending) {
    clearTimeout(clipboardPending.timer)
    clipboardPending = null
  }
  try {
    clipboard.clear()
  } catch (err) {
    console.error('[NullPass clipboard]', err?.message ?? err)
  }
})

function requestLock() {
  if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.send('native:lock')
}

function createWindow(port) {
  mainWindow = new BrowserWindow({
    width: 1180,
    height: 780,
    minWidth: 920,
    minHeight: 620,
    frame: false,
    backgroundColor: '#060609',
    // Mostra a janela imediatamente (fundo escuro) em vez de esperar o
    // 'ready-to-show': clique no ícone dá feedback instantâneo mesmo se a
    // GPU estiver lenta. O conteúdo aparece assim que carregar.
    show: true,
    title: 'NullPass',
    icon: ICON || undefined,
    webPreferences: {
      preload: join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: false,
      devTools: DEBUG,
    },
  })

  if (ICON) mainWindow.setIcon(ICON)
  mainWindow.setContentProtection(true)
  mainWindow.loadURL(`http://127.0.0.1:${port}/`)
  mainWindow.show()
  mainWindow.focus()

  // Se a página falhar (ex.: dist/ ausente), mostra o erro em vez de
  // ficar numa janela preta silenciosa — antes parecia que "não abriu".
  mainWindow.webContents.on('did-fail-load', (_e, code, desc, url) => {
    console.error(`[NullPass] falha ao carregar ${url}: ${code} ${desc}`)
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.loadURL(
        `data:text/html;charset=utf-8,${encodeURIComponent(`<body style="background:#060609;color:#fff;font-family:sans-serif;display:flex;align-items:center;justify-content:center;height:100vh"><div><h2>NullPass — falha ao carregar a interface (${code})</h2><p>Rode <code>npm run build</code> e reinstale com <code>./desktop/install-linux.sh</code>.</p></div>`)}`,
      )
    }
  })
  mainWindow.on('closed', () => {
    mainWindow = null
  })
  mainWindow.on('maximize', () => mainWindow?.webContents.send('native:maximize-changed', true))
  mainWindow.on('unmaximize', () => mainWindow?.webContents.send('native:maximize-changed', false))

  // Bloqueio ao perder o foco foi removido a pedido: trocar de janela não trava
  // mais o cofre. O travamento fica por conta do timeout de inatividade (botão
  // "Bloquear") e do sistema operacional (tela travada / suspensão, abaixo).

  // O renderer nunca navega para fora da UI local.
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//i.test(url)) shell.openExternal(url)
    return { action: 'deny' }
  })
  mainWindow.webContents.on('will-navigate', (event, target) => {
    const local = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?\//.test(target)
    if (!local) {
      event.preventDefault()
      if (/^https?:\/\//i.test(target)) shell.openExternal(target)
    }
  })

  // Nada de menu de contexto / inspecionar acidental.
  mainWindow.webContents.on('context-menu', (e) => e.preventDefault())

  // Exportações/backups baixados via diálogo nativo de salvar.
  mainWindow.webContents.session.on('will-download', (_event, item) => {
    dialogCount++
    item.setSaveDialogOptions({
      title: 'Salvar arquivo',
      defaultPath: join(app.getPath('documents'), item.getFilename()),
    })
    item.once('done', () => {
      dialogCount--
    })
  })

  if (DEBUG) {
    mainWindow.webContents.on('did-finish-load', () => {
      mainWindow.webContents
        .executeJavaScript(
          '(async () => { const b = window.nullpassNative; if (!b) return "bridge:ausente"; const v = await b.vaultLoad(); return v ? "bridge:ok vault:lido" : "bridge:ok vault:vazio"; })()',
        )
        .then((r) => console.log('[NullPass]', r))
        .catch((err) => console.error('[NullPass] debug:', err.message))
    })
  }
}

app.on('window-all-closed', () => {
  quitting = true
  app.quit()
})

app.on('gpu-process-crashed', (_e, killed) => {
  console.error(`[NullPass] GPU process crashed (killed=${killed})`)
})

app.whenReady().then(async () => {
  // Segunda instância já pediu quit — não cria servidor nem janela.
  if (!gotLock) return
  const t0 = Date.now()
  session.defaultSession.setPermissionRequestHandler((_wc, permission, callback) => {
    const allowed =
      permission === 'clipboard-read' ||
      permission === 'clipboard-write' ||
      permission === 'clipboard-sanitized-write' ||
      permission === 'publickey-credentials-create' ||
      permission === 'publickey-credentials-get'
    callback(allowed)
  })

  const port = await startStaticServer()
  createWindow(port)
  console.log(`[NullPass] janela criada em ${Date.now() - t0}ms (porta ${port})`)

  if (process.platform === 'win32' || process.platform === 'darwin') {
    powerMonitor.on('lock-screen', requestLock)
  }
  powerMonitor.on('suspend', requestLock)

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0 && !quitting) createWindow(port)
  })
}).catch((err) => {
  console.error('[NullPass desktop]', err?.message ?? err)
  app.exit(1)
})