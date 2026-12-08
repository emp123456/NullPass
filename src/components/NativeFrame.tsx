import { useEffect, useState } from 'react'
import { getNativeBridge } from '../lib/native'
import { Logo } from './Logo'

export function NativeFrame() {
  const native = getNativeBridge()
  const [maximized, setMaximized] = useState(false)

  useEffect(() => {
    if (!native) return
    let alive = true
    void native.isMaximized().then((m) => {
      if (alive) setMaximized(m)
    })
    const off = native.onMaximizeChange((m) => setMaximized(m))
    return () => {
      alive = false
      off()
    }
  }, [native])

  if (!native) return null

  const toggleMaximize = () => void native.toggleMaximize()

  return (
    <div className="native-bar" onDoubleClick={toggleMaximize}>
      <div className="native-brand">
        <Logo size={20} />
        <span className="native-brand-name">NullPass</span>
        <span className="native-brand-sub">cofre local · conhecimento zero</span>
      </div>
      <div className="native-controls">
        <button className="native-ctl" aria-label="Minimizar" onClick={() => void native.minimize()}>
          <svg viewBox="0 0 24 24" width="14" height="14">
            <path d="M5 12h14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </button>
        <button className="native-ctl" aria-label={maximized ? 'Restaurar' : 'Maximizar'} onClick={toggleMaximize}>
          {maximized ? (
            <svg viewBox="0 0 24 24" width="12" height="12">
              <rect x="6" y="9" width="11" height="9" rx="1.4" stroke="currentColor" strokeWidth="1.4" />
              <path d="M9 9V6.5A1.5 1.5 0 0 1 10.5 5H17a1.5 1.5 0 0 1 1.5 1.5V12a1.5 1.5 0 0 1-1.5 1.5H15" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          ) : (
            <svg viewBox="0 0 24 24" width="12" height="12">
              <rect x="5.5" y="5.5" width="13" height="13" rx="2" stroke="currentColor" strokeWidth="1.4" />
            </svg>
          )}
        </button>
        <button
          className="native-ctl native-close"
          aria-label="Fechar"
          onClick={() => void native.close()}
        >
          <svg viewBox="0 0 24 24" width="13" height="13">
            <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
          </svg>
        </button>
      </div>
    </div>
  )
}