import { useId, useRef, useState } from 'react'
import { controlClass } from './controlClass'

const MONTHS = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember']
const DAYS = ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']
const pad = (n) => String(n).padStart(2, '0')
const todayWib = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10)
const show = (v) => `${Number(v.slice(8, 10))} ${MONTHS[Number(v.slice(5, 7)) - 1].slice(0, 3)} ${v.slice(0, 4)}, ${v.slice(11, 13)}.${v.slice(14, 16)}`

function TimePart({ label, value, max, onCommit }) {
  const commit = (e) => {
    const n = Number.parseInt(e.target.value, 10)
    onCommit(pad(Number.isNaN(n) ? Number(value) : Math.min(max, Math.max(0, n))))
  }
  return (
    <input
      key={value}
      aria-label={label}
      inputMode="numeric"
      maxLength={2}
      defaultValue={value}
      onBlur={commit}
      onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), commit(e))}
      className={controlClass('sm', 'w-14 text-center')}
    />
  )
}

/**
 * Pilih tanggal dan jam (WIB) dengan kalender sendiri; pengganti <input type="datetime-local"> yang tampilannya
 * tidak bisa diatur. value/onChange memakai teks 'YYYY-MM-DDTHH:mm' (kosong = tanpa tenggat), sama dengan datetime-local.
 */
export default function DateTimeField({ value, onChange, placeholder = 'Pilih tanggal dan jam', className = '', ...props }) {
  const panelId = useId()
  const buttonRef = useRef(null)
  const panelRef = useRef(null)
  const [open, setOpen] = useState(false)
  const [place, setPlace] = useState({})
  const [view, setView] = useState({ y: 2026, m: 0 })
  const [pending, setPending] = useState('23:59') // jam untuk tanggal yang belum dipilih; 23.59 = akhir hari
  const date = value ? value.slice(0, 10) : ''
  const time = value ? value.slice(11, 16) : pending
  const [hh, mm] = time.split(':')

  const position = () => {
    const r = buttonRef.current.getBoundingClientRect()
    const up = window.innerHeight - r.bottom < 400 && r.top > window.innerHeight - r.bottom
    setPlace({
      ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
      left: Math.max(8, Math.min(r.left, document.documentElement.clientWidth - 296)),
    })
    const base = date || todayWib()
    setView({ y: Number(base.slice(0, 4)), m: Number(base.slice(5, 7)) - 1 })
  }
  const move = (d) => setView(({ y, m }) => { const t = y * 12 + m + d; return { y: Math.floor(t / 12), m: t % 12 } })
  const setTime = (next) => (value ? onChange(`${date}T${next}`) : setPending(next))
  const pick = (d) => onChange(`${d}T${time}`)

  const first = (new Date(Date.UTC(view.y, view.m, 1)).getUTCDay() + 6) % 7 // Senin = 0
  const count = new Date(Date.UTC(view.y, view.m + 1, 0)).getUTCDate()
  const cells = [...Array(first).fill(null), ...Array.from({ length: count }, (_, i) => i + 1)]
  const iso = (d) => `${view.y}-${pad(view.m + 1)}-${pad(d)}`
  const today = todayWib()

  return (
    <>
      <button
        {...props}
        ref={buttonRef}
        type="button"
        aria-haspopup="dialog"
        aria-expanded={open}
        popoverTarget={panelId}
        onClick={position}
        className={controlClass('md', `w-full inline-flex items-center justify-between gap-2 text-left cursor-pointer ${className}`)}
      >
        <span className={`truncate ${value ? '' : 'text-slate-400'}`}>{value ? show(value) : placeholder}</span>
        <span className="material-symbols-outlined shrink-0 !text-[18px] text-slate-500" aria-hidden="true">event</span>
      </button>
      <div
        ref={panelRef}
        id={panelId}
        popover="auto"
        role="dialog"
        aria-label="Pilih tanggal dan jam"
        onToggle={(e) => setOpen(e.newState === 'open')}
        style={place}
        className="fixed inset-auto m-0 w-72 rounded-2xl border border-slate-200 bg-white p-3 text-ink shadow-lg"
      >
        <div className="mb-2 flex items-center justify-between">
          <button type="button" aria-label="Bulan sebelumnya" onClick={() => move(-1)} className="h-8 w-8 rounded-full flex items-center justify-center cursor-pointer hover:bg-brand-soft outline-none focus-visible:ring-2 focus-visible:ring-brand">
            <span className="material-symbols-outlined !text-[20px]" aria-hidden="true">chevron_left</span>
          </button>
          <span aria-live="polite" className="text-sm font-bold">{MONTHS[view.m]} {view.y}</span>
          <button type="button" aria-label="Bulan berikutnya" onClick={() => move(1)} className="h-8 w-8 rounded-full flex items-center justify-center cursor-pointer hover:bg-brand-soft outline-none focus-visible:ring-2 focus-visible:ring-brand">
            <span className="material-symbols-outlined !text-[20px]" aria-hidden="true">chevron_right</span>
          </button>
        </div>
        <div className="grid grid-cols-7 text-center text-[11px] font-semibold text-slate-500">
          {DAYS.map((d) => <span key={d} className="py-1">{d}</span>)}
        </div>
        <div className="grid grid-cols-7 gap-y-0.5 text-center text-xs">
          {cells.map((d, i) => d === null ? <span key={`k${i}`} /> : (
            <button
              key={d}
              type="button"
              aria-pressed={iso(d) === date}
              aria-label={`${d} ${MONTHS[view.m]} ${view.y}`}
              onClick={() => pick(iso(d))}
              className={`mx-auto h-9 w-9 rounded-full cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-brand ${
                iso(d) === date ? 'bg-brand text-white font-bold' : iso(d) === today ? 'bg-brand-soft font-bold hover:bg-brand-line' : 'hover:bg-brand-soft'
              }`}
            >
              {d}
            </button>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-2 border-t border-slate-200 pt-3">
          <span className="material-symbols-outlined !text-[18px] text-slate-500" aria-hidden="true">schedule</span>
          <span className="text-xs font-semibold">Jam (WIB)</span>
          <span className="ml-auto flex items-center gap-1">
            <TimePart label="Jam" value={hh} max={23} onCommit={(h) => setTime(`${h}:${mm}`)} />
            <span aria-hidden="true">:</span>
            <TimePart label="Menit" value={mm} max={59} onCommit={(m) => setTime(`${hh}:${m}`)} />
          </span>
        </div>
        <div className="mt-3 flex items-center justify-between">
          <button type="button" disabled={!value} onClick={() => onChange('')} className="min-h-8 px-3 rounded-full text-xs font-semibold text-rose-700 cursor-pointer hover:bg-rose-50 disabled:opacity-40 disabled:cursor-default outline-none focus-visible:ring-2 focus-visible:ring-brand">
            Hapus tenggat
          </button>
          <button type="button" onClick={() => panelRef.current.hidePopover()} className="min-h-8 px-4 rounded-full bg-brand text-white text-xs font-bold cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-accent">
            Selesai
          </button>
        </div>
      </div>
    </>
  )
}
