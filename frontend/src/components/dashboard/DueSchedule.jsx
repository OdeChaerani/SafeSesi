import { useState } from 'react'
import { dueDays, hasDueAfter, isLocked } from '../../utils/dueDate'
import { formatDateTime } from '../../utils/format'
import Panel from '../ui/Panel'
import { Bone } from '../ui/Skeleton'

const DAYS = 14
const TONES = [['bg-cream', 'text-amber-700'], ['bg-pink-soft', 'text-rose-700'], ['bg-brand-soft', 'text-brand']]
// `date` = YYYY-MM-DD (WIB); dibaca sebagai tengah hari UTC agar harinya tidak bergeser.
const part = (date, options) => new Date(`${date}T12:00:00Z`).toLocaleDateString('id-ID', { timeZone: 'UTC', ...options })
const at = (day) => ((day + 0.5) / DAYS) * 100

const PAGE_BUTTON = 'h-9 w-9 flex items-center justify-center rounded-full border border-slate-200 text-brand cursor-pointer hover:bg-slate-50 disabled:opacity-40 disabled:cursor-default outline-none focus-visible:ring-2 focus-visible:ring-brand'

/**
 * Linimasa tenggat 14 hari: satu baris per latihan, pil diletakkan di tanggal tenggatnya.
 * Tombol panah berpindah per 14 hari, mulai hari ini. Yang sudah lewat tenggat tetap ada di daftar kartu di bawahnya. `items` undefined = sedang memuat.
 */
export default function DueSchedule({ items, onOpenBriefing }) {
  const [page, setPage] = useState(0)
  const days = dueDays(items ?? [], undefined, DAYS * (page + 1)).slice(-DAYS)
  const hasNext = hasDueAfter(items ?? [], days.at(-1).date)
  const range = [days[0], days.at(-1)].map((d) => part(d.date, { day: 'numeric', month: 'short' })).join(' – ')
  const rows = days.flatMap((d, day) => d.items.map((item) => ({ item, day })))

  return (
    <Panel as="section" round="2xl" aria-label="Agenda latihan" className="p-5 flex flex-col gap-3 min-w-0">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold font-display text-ink">Agenda latihan kelas</h2>
          <p className="text-xs text-slate-600" aria-live="polite">{range}, menurut tenggat pengumpulan.</p>
        </div>
        <div className="flex gap-1.5">
          <button type="button" aria-label="Dua minggu sebelumnya" disabled={page === 0} onClick={() => setPage(page - 1)} className={PAGE_BUTTON}>
            <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">chevron_left</span>
          </button>
          <button type="button" aria-label="Dua minggu berikutnya" disabled={!hasNext} onClick={() => setPage(page + 1)} className={PAGE_BUTTON}>
            <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">chevron_right</span>
          </button>
        </div>
      </div>
      <div className="flex-1 overflow-x-auto">
        <div className="relative flex min-h-full min-w-[34rem] flex-col">
          {days.map(({ date }, day) => (
            <span
              key={date}
              aria-hidden="true"
              className={`absolute top-0 bottom-6 border-l border-dashed ${page === 0 && day === 0 ? 'border-brand' : 'border-slate-200'}`}
              style={{ left: `${at(day)}%` }}
            />
          ))}
          <ul className="relative flex flex-1 flex-col justify-center gap-2 py-3 min-h-40">
            {rows.map(({ item, day }, i) => {
              // Tenggat terdekat dibuat pekat agar langsung terlihat.
              const first = page === 0 && i === 0
              const [tone, ink] = first ? ['bg-brand shadow-lg', 'text-brand'] : TONES[i % TONES.length]
              const locked = isLocked(item)
              return (
                // Geser sebanding posisi: pil selalu menutupi tanggalnya dan tidak keluar dari grafik.
                <li key={`${item.classId}-${item.id}`} className="relative h-14">
                  <button
                    type="button"
                    disabled={locked}
                    onClick={() => onOpenBriefing(item, item.classId)}
                    aria-label={`${item.title}, kelas ${item.classTitle}, tenggat ${formatDateTime(item.due_at)}${locked ? ', terkunci' : ''}`}
                    title={`${item.classTitle} · Tenggat ${formatDateTime(item.due_at)}`}
                    className={`ss-lift absolute top-0 flex h-14 max-w-[16rem] items-center gap-2 rounded-full pl-1.5 pr-4 text-left cursor-pointer disabled:cursor-not-allowed disabled:opacity-60 outline-none focus-visible:ring-2 focus-visible:ring-brand ${tone}`}
                    style={{ left: `${at(day)}%`, transform: `translateX(-${at(day)}%)` }}
                  >
                    <span className={`h-9 w-9 shrink-0 rounded-full bg-white flex items-center justify-center ${ink}`}>
                      <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">{locked ? 'lock' : 'event'}</span>
                    </span>
                    <span className="min-w-0">
                      <span className={`block truncate text-xs font-bold leading-tight ${first ? 'text-white' : 'text-ink'}`}>{item.title}</span>
                      <span className={`block truncate text-[11px] leading-tight ${first ? 'text-brand-on' : 'text-slate-700'}`}>{item.classTitle}</span>
                      <span className={`block truncate text-[11px] leading-tight ${first ? 'text-brand-on-muted' : 'text-slate-600'}`}>{part(days[day].date, { weekday: 'short', day: 'numeric', month: 'short' })}</span>
                    </span>
                  </button>
                </li>
              )
            })}
            {rows.length === 0 && !items && (
              <li role="status" className="flex gap-3">
                <span className="sr-only">Memuat agenda</span>
                <Bone className="h-14 w-56 max-w-[40%] rounded-full" />
                <Bone className="h-14 w-56 max-w-[40%] rounded-full" />
              </li>
            )}
            {rows.length === 0 && items && (
              <li className="self-center rounded-full bg-slate-50 px-4 py-2 text-xs text-slate-600">Tidak ada tenggat pada rentang ini</li>
            )}
          </ul>
          <div className="flex text-[11px] text-slate-500" aria-hidden="true">
            {days.map(({ date }, day) => (
              <span key={date} className={`flex-1 text-center tabular-nums ${page === 0 && day === 0 ? 'font-bold text-brand' : ''}`}>
                {page === 0 && day === 0 ? 'Hari ini' : part(date, { day: 'numeric' })}
              </span>
            ))}
          </div>
        </div>
      </div>
    </Panel>
  )
}
