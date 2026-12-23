import Badge from '../ui/Badge'
import Tooltip from '../ui/Tooltip'
import { MITI_CODES, codeFullName } from '../../utils/mitiCodes'
import { usePrinting } from '../../context/printContext'

export function CodeChip({ code }) {
  const c = MITI_CODES[code]
  return (
    <Tooltip text={<><b>{c.name}</b> · {c.info}</>} width="w-56" focusable={false}>
      <button type="button" className="cursor-help rounded-full transition-transform duration-150 hover:scale-110 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-accent" aria-label={`${codeFullName(code)}. ${c.info}`}>
        <Badge variant="primary">{c.label}</Badge>
      </button>
    </Tooltip>
  )
}

// Istilah bergaris titik-titik: artinya muncul saat disorot kursor atau difokus (keyboard, ketuk).
export function Term({ meaning, children }) {
  return (
    <Tooltip text={meaning} width="w-52" focusable={false} decorative className="inline-block">
      <button type="button" className="cursor-help text-left underline decoration-dotted underline-offset-4 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-accent">
        {children}
        <span className="sr-only">: {meaning}</span>
      </button>
    </Tooltip>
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
