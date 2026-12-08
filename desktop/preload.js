const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('nullpassNative', {
  isNative: true,
  platform: process.platform,
  minimize: () => ipcRenderer.invoke('native:minimize'),
  toggleMaximize: () => ipcRenderer.invoke('native:toggle-maximize'),
  close: () => ipcRenderer.invoke('native:close'),
  isMaximized: () => ipcRenderer.invoke('native:is-maximized'),
  onMaximizeChange: (cb) => {
    const handler = (_e, value) => cb(value)
    ipcRenderer.on('native:maximize-changed', handler)
    return () => ipcRenderer.removeListener('native:maximize-changed', handler)
  },
  vaultLoad: () => ipcRenderer.invoke('native:vault-load'),
  vaultSave: (content) => ipcRenderer.invoke('native:vault-save', content),
  vaultWipe: () => ipcRenderer.invoke('native:vault-wipe'),
  info: () => ipcRenderer.invoke('native:info'),
  pickAndReadText: (accept) => ipcRenderer.invoke('native:pick-file', accept),
  clipboardCopy: (text) => ipcRenderer.invoke('native:clipboard-copy', text),
  clipboardClear: () => ipcRenderer.invoke('native:clipboard-clear'),
  authState: () => ipcRenderer.invoke('native:auth-state'),
  authSetState: (state) => ipcRenderer.invoke('native:auth-set-state', state),
  authReset: () => ipcRenderer.invoke('native:auth-reset'),
  onLock: (cb) => {
    const handler = () => cb()
    ipcRenderer.on('native:lock', handler)
    return () => ipcRenderer.removeListener('native:lock', handler)
  },
})