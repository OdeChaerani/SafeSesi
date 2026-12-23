import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

const MARGIN = 8

/**
 * Keterangan singkat di bawah `children` saat disorot kursor atau difokus (keyboard, ketuk).
 * Kotaknya digambar di luar wadahnya (portal, posisi tetap) dan dijaga tetap di dalam layar, jadi tidak terpotong
 * kartu atau panel yang memakai overflow-hidden.
 * align: 'left' | 'center' | 'right' = sisi kotak yang dirapatkan ke elemennya.
 * focusable=false: `children` sudah bisa difokus sendiri (mis. tombol). decorative: artinya sudah dibacakan di tempat lain.
 * side: 'bottom' (default) atau 'right' (di samping, mis. menu samping yang sempit).
 * width: kelas lebar kotak.
 */
export default function Tooltip({ text, align = 'center', side = 'bottom', width = 'w-max max-w-[14rem]', focusable = true, decorative = false, children, className = '' }) {
  const id = useId()
  const anchor = useRef(null)
  const box = useRef(null)
  const [open, setOpen] = useState(false)
  const [pos, setPos] = useState(null)

  useLayoutEffect(() => {
    if (!open) return
    const a = anchor.current.getBoundingClientRect()
    const w = box.current.offsetWidth
    if (side === 'right') {
      const top = Math.min(Math.max(a.top + a.height / 2 - box.current.offsetHeight / 2, MARGIN), window.innerHeight - box.current.offsetHeight - MARGIN)
      setPos({ left: Math.min(a.right + 6, document.documentElement.clientWidth - w - MARGIN), top })
      return
    }
    const want = align === 'left' ? a.left : align === 'right' ? a.right - w : a.left + a.width / 2 - w / 2
    const left = Math.min(Math.max(want, MARGIN), document.documentElement.clientWidth - w - MARGIN)
    setPos({ left, top: a.bottom + 6 })
  }, [open, align, side, text])

  // Posisi tetap menjadi basi bila halaman digulir.
  useEffect(() => {
    if (!open) return undefined
    const close = () => setOpen(false)
    window.addEventListener('scroll', close, true)
    return () => window.removeEventListener('scroll', close, true)
  }, [open])

  const show = () => setOpen(true)
  const hide = () => {
    setOpen(false)
    setPos(null)
  }

  return (
    <span ref={anchor} className={`relative inline-flex ${className}`} onPointerEnter={show} onPointerLeave={hide} onFocus={show} onBlur={hide}>
      {focusable ? (
        <span tabIndex={0} aria-describedby={open && !decorative ? id : undefined} className="cursor-help rounded-full focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
          {children}
        </span>
      ) : children}
      {open && createPortal(
        <span
          ref={box}
          id={id}
          role={decorative ? undefined : 'tooltip'}
          aria-hidden={decorative || undefined}
          style={{ left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden' }}
          className={`ss-menu pointer-events-none fixed z-[100] ${width} rounded-lg bg-ink px-2.5 py-1.5 text-left text-[11px] font-medium normal-case leading-snug tracking-normal text-white shadow-lg`}
        >
          {text}
        </span>,
        document.body,
      )}
    </span>
  )
}
