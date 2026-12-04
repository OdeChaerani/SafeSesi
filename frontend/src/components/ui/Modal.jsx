import { useEffect, useRef } from 'react'

/**
 * Dialog di tengah layar. Dipasang hanya selama terbuka; showModal() memberi Esc, jebakan fokus,
 * dan membuat halaman di belakang inert. `closeOnBackdrop` = klik di luar isi ikut menutup.
 */
export default function Modal({ labelledBy, onClose, closeOnBackdrop = false, className = '', children }) {
  const ref = useRef(null)
  useEffect(() => {
    if (!ref.current.open) ref.current.showModal()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      onClose={onClose}
      onClick={(e) => closeOnBackdrop && e.target === ref.current && onClose()}
      className={`m-auto rounded-2xl p-0 shadow-xl backdrop:bg-black/40 ${className}`}
    >
      {children}
    </dialog>
  )
}
