import { useEffect, useRef, useState } from 'react'
import { useConfirm } from '../../hooks/useConfirm'
import CloseButton from '../ui/CloseButton'

const EXIT_MS = 180

/**
 * Panel samping (dialog modal) untuk formulir. Dipasang hanya selama terbuka.
 * children({ requestClose, dismiss }): requestClose menutup lewat konfirmasi `guard` (null = langsung), dismiss(after)
 * menutup dengan animasi lalu menjalankan `after`. `busy` menahan penutupan selama menyimpan.
 */
export default function SidePanel({ title, description, wide = false, guard = null, busy = false, closeTour, onClose, children }) {
  const confirm = useConfirm()
  const [isClosing, setIsClosing] = useState(false)
  const dialogRef = useRef(null)
  const closingRef = useRef(false)

  // showModal() memberi jebakan fokus bawaan browser: halaman di belakang menjadi inert.
  useEffect(() => {
    if (!dialogRef.current.open) dialogRef.current.showModal()
  }, [])

  const dismiss = (after) => {
    closingRef.current = true
    setIsClosing(true)
    setTimeout(() => {
      dialogRef.current?.close()
      after()
    }, EXIT_MS)
  }

  const requestClose = async () => {
    if (busy || closingRef.current) return
    if (guard && !(await confirm({ ...guard, confirmLabel: 'Tutup', danger: true }))) return
    if (closingRef.current) return
    dismiss(onClose)
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="side-panel-title"
      className={`ss-drawer ${wide ? 'ss-drawer-wide' : ''} ${isClosing ? 'ss-drawer-closing' : ''}`}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        requestClose()
      }}
      onCancel={(e) => {
        e.preventDefault()
        requestClose()
      }}
      onClose={() => {
        if (!closingRef.current) onClose() // ditutup paksa oleh browser
      }}
      // Klik pada latar gelap dilaporkan dengan target dialog itu sendiri.
      onMouseDown={(e) => {
        if (e.target === dialogRef.current) requestClose()
      }}
    >
      <div className="h-full flex flex-col bg-white text-ink">
        <header className="flex items-start justify-between gap-3 px-5 py-3 bg-brand-line">
          <div className="min-w-0">
            <h2 id="side-panel-title" className="text-lg font-bold font-display">{title}</h2>
            <p className="text-xs text-slate-700 mt-0.5 break-words">{description}</p>
          </div>
          <CloseButton label="Tutup panel" data-tour={closeTour} onClick={requestClose} />
        </header>
        {/* eslint-disable-next-line react-hooks/refs -- keduanya hanya dipanggil dari penangan peristiwa, bukan saat render */}
        {children({ requestClose, dismiss })}
      </div>
    </dialog>
  )
}
