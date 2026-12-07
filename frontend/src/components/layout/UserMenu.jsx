import { useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { getRoleLabel } from '../../services/auth'

// Gaya mengikuti dropdown bersama (ui/Select.jsx).
const itemClass =
  'w-full min-h-9 px-3 flex items-center gap-2.5 rounded-xl text-xs text-left whitespace-nowrap cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent'

/** Tombol nama + role di header dengan dropdown Profil dan Keluar. */
export default function UserMenu({ user, onLogout }) {
  const navigate = useNavigate()
  const [isOpen, setIsOpen] = useState(false)
  const rootRef = useRef(null)
  const buttonRef = useRef(null)

  useEffect(() => {
    if (!isOpen) return undefined
    const onPointerDown = (e) => {
      if (!rootRef.current?.contains(e.target)) setIsOpen(false)
    }
    const onKeyDown = (e) => {
      if (e.key !== 'Escape') return
      setIsOpen(false)
      buttonRef.current?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKeyDown)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKeyDown)
    }
  }, [isOpen])

  const select = (action) => () => {
    setIsOpen(false)
    action?.()
  }

  return (
    <div
      ref={rootRef}
      className="relative"
      onBlur={(e) => {
        // Fokus keyboard pindah ke luar menu (Tab): tutup.
        if (e.relatedTarget && !e.currentTarget.contains(e.relatedTarget)) setIsOpen(false)
      }}
    >
      <button
        ref={buttonRef}
        type="button"
        onClick={() => setIsOpen((prev) => !prev)}
        aria-expanded={isOpen}
        aria-controls="user-menu"
        className="flex items-center gap-2 pl-1.5 pr-2 py-1 rounded-full hover:bg-white/10 transition cursor-pointer"
      >
        <span className="w-9 h-9 rounded-full bg-brand-soft flex items-center justify-center shrink-0">
          <span className="material-symbols-outlined text-brand text-[20px]" aria-hidden="true">person</span>
        </span>
        <span className="flex flex-col items-start min-w-0 max-w-[10rem] leading-tight">
          <span className="text-xs font-semibold text-white truncate max-w-full">{user.name}</span>
          <span className="text-[10px] text-brand-on-muted truncate max-w-full">{getRoleLabel(user.role)}</span>
        </span>
        <span className="material-symbols-outlined text-[16px] text-brand-on-muted" aria-hidden="true">expand_more</span>
      </button>

      {isOpen && (
        <div
          id="user-menu"
          className="ss-menu absolute right-0 mt-1.5 min-w-40 p-1.5 rounded-2xl border border-slate-200 bg-white shadow-lg origin-top-right"
        >
          <button type="button" className={`${itemClass} text-ink hover:bg-brand-soft`} onClick={select(() => navigate('/profil'))}>
            <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">badge</span>
            Profil
          </button>
          <button type="button" className={`${itemClass} text-rose-600 hover:bg-rose-50`} onClick={select(onLogout)}>
            <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">logout</span>
            Keluar
          </button>
        </div>
      )}
    </div>
  )
}
