import { useState } from 'react'
import Badge from '../ui/Badge'
import { MITI_CODES, codeFullName } from '../../utils/mitiCodes'
import { usePrinting } from '../../context/printContext'

export function CodeChip({ code }) {
  const c = MITI_CODES[code]
  return (
    <span className="relative group inline-flex">
      <button type="button" className="cursor-help rounded-full transition-transform duration-150 hover:scale-110 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent" aria-label={`${codeFullName(code)}. ${c.info}`}>
        <Badge variant="primary">{c.label}</Badge>
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute left-0 top-full mt-1 z-20 w-56 rounded-lg bg-ink text-white text-[11px] leading-snug px-2.5 py-1.5 shadow-lg opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-all duration-150"
      >
        <b>{c.name}</b> · {c.info}
      </span>
    </span>
  )
}

// Istilah bergaris titik-titik: artinya muncul saat disorot kursor atau difokus (keyboard, ketuk).
export function Term({ meaning, children }) {
  const [alignRight, setAlignRight] = useState(false)
  const place = (e) => setAlignRight(e.currentTarget.getBoundingClientRect().left + 220 > document.documentElement.clientWidth)
  return (
    <span className="relative group/term inline-block" onPointerEnter={place} onFocus={place}>
      <button type="button" className="cursor-help text-left underline decoration-dotted underline-offset-4 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
        {children}
        <span className="sr-only">: {meaning}</span>
      </button>
      <span
        aria-hidden="true"
        className={`${alignRight ? 'right-0' : 'left-0'} pointer-events-none absolute top-full mt-1.5 z-30 w-52 text-left rounded-lg bg-ink text-white text-[11px] font-medium normal-case tracking-normal leading-snug px-2.5 py-1.5 shadow-lg opacity-0 translate-y-1 group-hover/term:opacity-100 group-hover/term:translate-y-0 group-focus-within/term:opacity-100 group-focus-within/term:translate-y-0 transition-all duration-150`}
      >
        {meaning}
      </span>
    </span>
  )
}

// end: tombol tetap di kanan saat isinya terbuka (dipakai di bawah gelembung chatmu).
// Saat dicetak isinya tampil terbuka bila showInPrint, selain itu tidak dicetak sama sekali (tombol mati tidak berguna di kertas).
export function Reason({ children, label = 'Lihat alasan', end = false, showInPrint = false }) {
  const printing = usePrinting()
  if (printing) return showInPrint ? <div className="text-xs leading-relaxed text-slate-700">{children}</div> : null
  return (
    <details className="group text-xs text-ink">
      <summary className={`cursor-pointer list-none text-brand font-semibold flex items-center gap-0.5 w-fit hover:text-ink transition-colors ${end ? 'ml-auto' : ''}`}>
        <span className="material-symbols-outlined text-[16px] group-open:rotate-90 transition-transform">chevron_right</span>
        {label}
      </summary>
      <div className="ss-fade-in mt-2 leading-relaxed text-slate-600">{children}</div>
    </details>
  )
}
