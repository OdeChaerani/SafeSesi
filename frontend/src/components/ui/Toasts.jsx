import { useCallback, useEffect, useState } from 'react'
import CloseButton from './CloseButton'

const EXIT_MS = 180
const SUCCESS_MS = 5000

function Toast({ toast, onDismiss }) {
  const [isLeaving, setIsLeaving] = useState(false)
  const isError = toast.type === 'error'

  const leave = useCallback(() => {
    setIsLeaving(true)
    setTimeout(() => onDismiss(toast.id), EXIT_MS)
  }, [onDismiss, toast.id])

  // Pesan galat tidak hilang sendiri agar sempat dibaca.
  useEffect(() => {
    if (isError) return undefined
    const timer = setTimeout(leave, SUCCESS_MS)
    return () => clearTimeout(timer)
  }, [isError, leave])

  return (
    <div
      role={isError ? 'alert' : undefined}
      className={`pointer-events-auto flex items-center gap-2.5 pl-3 pr-1.5 py-1.5 rounded-2xl border border-slate-200 bg-white shadow-lg ${
        isLeaving ? 'ss-toast-out' : 'ss-toast-in'
      }`}
    >
      <span
        className={`w-7 h-7 rounded-full flex items-center justify-center shrink-0 ${
          isError ? 'bg-rose-100 text-rose-600' : 'bg-emerald-100 text-emerald-600'
        }`}
      >
        <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">
          {isError ? 'error' : 'check_circle'}
        </span>
      </span>
      <span className="flex-1 min-w-0 text-xs md:text-sm text-slate-800">{toast.message}</span>
      <CloseButton label="Tutup notifikasi" onClick={leave} />
    </div>
  )
}

/** Wadah toast selalu ada di DOM agar perubahan isinya dibacakan pembaca layar. */
export default function Toasts({ toasts, onDismiss }) {
  return (
    <div
      aria-live="polite"
      // ss-app: agar override mode gelap berlaku, karena wadah ini di luar tata letak halaman.
      className="ss-app fixed z-[60] top-[4.5rem] left-1/2 -translate-x-1/2 w-[min(28rem,calc(100vw-2rem))] flex flex-col items-center gap-2 pointer-events-none"
    >
      {toasts.map((toast) => (
        <Toast key={toast.id} toast={toast} onDismiss={onDismiss} />
      ))}
    </div>
  )
}
