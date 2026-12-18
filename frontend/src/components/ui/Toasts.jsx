import { useCallback, useEffect, useState } from 'react'
import CloseButton from './CloseButton'

const EXIT_MS = 180
const AUTO_HIDE_MS = { success: 5000, warning: 10000, error: 8000 }
const KINDS = {
  success: { icon: 'check_circle', tone: 'bg-emerald-100 text-emerald-600' },
  warning: { icon: 'timer', tone: 'bg-amber-100 text-amber-700' },
  error: { icon: 'error', tone: 'bg-rose-100 text-rose-600' },
}

function Toast({ toast, onDismiss }) {
  const [isLeaving, setIsLeaving] = useState(false)
  const isError = toast.type === 'error'
  const kind = KINDS[toast.type] ?? KINDS.success

  const leave = useCallback(() => {
    setIsLeaving(true)
    setTimeout(() => onDismiss(toast.id), EXIT_MS)
  }, [onDismiss, toast.id])

  // Galat diberi waktu baca lebih lama, tetap hilang sendiri.
  useEffect(() => {
    const timer = setTimeout(leave, AUTO_HIDE_MS[toast.type] ?? AUTO_HIDE_MS.success)
    return () => clearTimeout(timer)
  }, [leave, toast.type])

  return (
    <div
      role={isError || toast.type === 'warning' ? 'alert' : undefined}
      className={`pointer-events-auto flex items-center gap-3 w-full pl-3 pr-2 py-2.5 rounded-full border border-slate-200 bg-white shadow-lg shadow-slate-900/10 ${
        isLeaving ? 'ss-toast-out' : 'ss-toast-in'
      }`}
    >
      <span
        className={`w-9 h-9 rounded-full flex items-center justify-center shrink-0 ${kind.tone}`}
      >
        <span className="material-symbols-outlined !text-[22px]" aria-hidden="true">
          {kind.icon}
        </span>
      </span>
      <span className="flex-1 min-w-0 text-sm leading-snug text-slate-800">{toast.message}</span>
      <CloseButton label="Tutup notifikasi" onClick={leave} />
    </div>
  )
}

/** Wadah toast selalu ada di DOM agar perubahan isinya dibacakan pembaca layar. */
export default function Toasts({ toasts, onDismiss }) {
  return (
    <div
      aria-live="polite"
      // ss-app: agar override mode gelap berlaku, karena wadah ini di luar tata letak halaman. !bg-transparent: .dark .ss-app mengecat latar, dan itu tampak sebagai kotak di belakang toast.
      className="ss-app !bg-transparent fixed z-[60] top-[4.5rem] left-1/2 -translate-x-1/2 w-[min(28rem,calc(100vw-2rem))] flex flex-col items-center gap-2 pointer-events-none"
    >
      {toasts.map((toast) => (
        <Toast key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  )
}
