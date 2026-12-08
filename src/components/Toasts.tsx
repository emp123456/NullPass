import { useNullPass, type ToastKind } from '../ctx'
import { IconCheck, IconX, IconShield } from './Icons'

function ToastIcon({ kind }: { kind: ToastKind }) {
  if (kind === 'success') return <IconCheck />
  if (kind === 'error') return <IconX />
  return <IconShield />
}

export function Toasts() {
  const { toasts, dismissToast } = useNullPass()
  return (
    <div className="toasts" role="status" aria-live="polite">
      {toasts.map((t) => (
        <div key={t.id} className={`toast toast-${t.kind}`}>
          <span className="toast-icon">
            <ToastIcon kind={t.kind} />
          </span>
          <span className="toast-msg">{t.message}</span>
          <button className="toast-close" onClick={() => dismissToast(t.id)} aria-label="Fechar">
            <IconX />
          </button>
        </div>
      ))}
    </div>
  )
}
