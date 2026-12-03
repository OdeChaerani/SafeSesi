import { Link } from 'react-router-dom'
import { formatDateTime } from '../../utils/format'

// Sampul dibuat dari warna dan pola CSS (tanpa gambar), dipilih tetap menurut id kelas.
const COVERS = [
  { color: '#00b894', dots: 'rgba(255,255,255,.22)' },
  { color: '#8c7ae6', dots: 'rgba(255,255,255,.25)' },
  { color: '#fd79a8', dots: 'rgba(255,255,255,.25)' },
  { color: '#f5b51b', dots: 'rgba(255,255,255,.3)' },
  { color: '#4cc9d8', dots: 'rgba(255,255,255,.28)' },
  { color: '#352f55', dots: 'rgba(255,255,255,.14)' },
]

function Cover({ id }) {
  const { color, dots } = COVERS[id % COVERS.length]
  return (
    <div
      aria-hidden="true"
      className="h-28 rounded-t-xl"
      style={{
        backgroundColor: color,
        backgroundImage: `radial-gradient(circle at 20% 30%, ${dots} 0 18px, transparent 19px), radial-gradient(circle at 70% 60%, ${dots} 0 28px, transparent 29px), radial-gradient(circle at 92% 15%, ${dots} 0 12px, transparent 13px)`,
      }}
    />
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
        <div className="h-full rounded-full bg-[#352f55] transition-all" style={{ width: `${percent}%` }} />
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
        className="block h-full bg-white rounded-xl shadow-xs border border-slate-100 hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 outline-none focus-visible:ring-2 focus-visible:ring-white focus-visible:ring-offset-2 focus-visible:ring-offset-[#352f55]"
      >
        <Cover id={klass.id} />
        <div className="p-4 flex flex-col gap-1.5">
          <span className="w-fit bg-[#ede9fe] text-[#352f55] text-[11px] px-2 py-0.5 rounded-full font-semibold">{klass.academic_year}</span>
          <h2 className="text-sm md:text-base text-[#1e1a34] leading-snug font-bold">{klass.name}</h2>
          <p className="text-xs text-slate-600">{subtitle}</p>
          <Progress {...progress} />
          {klass.next_due_at && (
            <p className="flex items-center gap-1 text-[11px] text-slate-600 mt-1">
              <span className="material-symbols-outlined text-[14px]" aria-hidden="true">event</span>
              Tenggat terdekat: {formatDateTime(klass.next_due_at)}
            </p>
          )}
          {children}
        </div>
      </Link>
    </li>
  )
}
