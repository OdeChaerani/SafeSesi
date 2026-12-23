import { Link } from 'react-router-dom'
import { formatDateTime } from '../../utils/format'

// Sampul pastel bertema dengan lingkaran hiasan, dipilih tetap menurut id kelas.
const COVERS = ['bg-brand-line', 'bg-cream', 'bg-pink-soft']

function Cover({ id, year }) {
  return (
    <div
      className={`flex h-20 items-end rounded-t-2xl p-3 ${COVERS[id % COVERS.length]}`}
      style={{ backgroundImage: 'radial-gradient(circle at 82% 35%, rgba(255,255,255,.45) 0 34px, transparent 35px), radial-gradient(circle at 94% 90%, rgba(255,255,255,.35) 0 22px, transparent 23px)' }}
    >
      <span className="rounded-full bg-white/80 px-2.5 py-0.5 text-[11px] font-semibold text-brand">{year}</span>
    </div>
  )
}

/** `unit` = satuan yang dihitung, mis. "latihan". total 0 menampilkan `emptyText`. */
function Progress({ done, total, unit, emptyText }) {
  if (total === 0) return <p className="text-[11px] text-slate-500 mt-2">{emptyText}</p>
  const shown = Math.min(done, total)
  const percent = Math.round((shown / total) * 100)
  return (
    <div className="mt-2">
      <div role="progressbar" aria-label={`${unit} yang sudah selesai`} aria-valuemin={0} aria-valuemax={total} aria-valuenow={shown} className="h-1.5 rounded-full bg-slate-200 overflow-hidden">
        <div className="h-full rounded-full bg-brand transition-all" style={{ width: `${percent}%` }} />
      </div>
      <p className="text-[11px] text-slate-600 mt-1">{shown} dari {total} {unit} selesai · {percent}%</p>
    </div>
  )
}

/**
 * Kartu satu kelas, dipakai mahasiswa dan dosen: sampul, tahun, nama, `subtitle`, progres, tenggat terdekat,
 * lalu `children`. Berupa <li>; taruh di dalam <ul>.
 */
export default function ClassCardBase({ klass, to, index = 0, subtitle, progress, children }) {
  return (
    <li className="ss-fade-up" style={{ animationDelay: `${index * 50}ms` }}>
      <Link
        to={to}
        className="flex h-full flex-col ss-lift bg-white rounded-2xl shadow-xs border border-slate-200 outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
      >
        <Cover id={klass.id} year={klass.academic_year} />
        <div className="flex flex-1 flex-col gap-1.5 p-4">
          <h2 className="text-sm md:text-base text-ink leading-snug font-bold">{klass.name}</h2>
          <p className="text-xs text-slate-600">{subtitle}</p>
          <Progress {...progress} />
          <div className="mt-auto flex flex-col items-start gap-2 pt-2">
            {klass.next_due_at && (
              <p className="flex items-center gap-1.5 rounded-full bg-cream px-3 py-1 text-xs text-ink">
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">event</span>
                Tenggat terdekat: {formatDateTime(klass.next_due_at)}
              </p>
            )}
            {children}
          </div>
        </div>
      </Link>
    </li>
  )
}
