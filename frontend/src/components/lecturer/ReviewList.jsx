import { formatDateTime, formatDuration } from '../../utils/format'
import { EVALUATION_LABELS } from '../../utils/lecturer'
import Avatar from '../ui/Avatar'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import Panel from '../ui/Panel'
import ToneBadge from '../ui/ToneBadge'

const REVIEW_COLUMNS = 'md:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1fr)_10rem_8rem] md:gap-3'

export function EvaluationBadge({ status }) {
  const label = EVALUATION_LABELS[status]
  return <Badge variant={label.variant}>{label.text}</Badge>
}

export function ReviewStatus({ session }) {
  const others = session.reviewer_count - (session.reviewed_by_me ? 1 : 0)
  return (
    <>
      <Badge variant={session.reviewed_by_me ? 'success' : 'warning'}>
        {session.reviewed_by_me ? (session.my_score != null ? `Dinilai: ${session.my_score}` : 'Sudah dinilai') : 'Perlu tinjauan'}
      </Badge>
      {others > 0 && <span className="block text-[11px] text-slate-600 mt-0.5">{others} dosen lain sudah meninjau</span>}
    </>
  )
}

export function ReviewLink({ sessionId, label }) {
  return (
    <Button to={`/evaluasi/${sessionId}`} variant="outline" size="sm" className="min-h-8 whitespace-nowrap justify-center md:w-full" aria-label={`Tinjau sesi ${label}`}>
      Tinjau
    </Button>
  )
}

/** Sesi yang perlu tinjauan (Beranda), bergaya daftar riwayat mahasiswa. */
export default function ReviewList({ items }) {
  return (
    <Panel round="2xl">
      {/* Judul kolom hanya hiasan visual; tiap baris sudah terbaca utuh oleh pembaca layar. */}
      <div aria-hidden="true" className={`hidden md:grid ${REVIEW_COLUMNS} px-5 py-3 rounded-t-2xl border-b border-slate-200 bg-brand-soft text-xs font-semibold text-brand text-center`}>
        <span className="text-left">Mahasiswa</span>
        <span className="text-left">Waktu</span>
        <span>Kelas</span>
        <span>Status</span>
        <span>Aksi</span>
      </div>
      <ul className="flex flex-col gap-1 p-1">
        {items.map((s, index) => (
          <li
            key={s.id}
            data-tour={index === Math.min(3, items.length - 1) ? 'dosen-tinjauan-baris' : undefined} // batas bawah sorotan tur: empat baris teratas
            style={{ animationDelay: `${index * 40}ms` }}
            className={`ss-fade-up flex flex-col items-start gap-2 md:grid md:items-center ${REVIEW_COLUMNS} rounded-2xl px-4 py-3 transition duration-200 hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_8px_20px_-8px_rgba(30,26,52,0.25)]`}
          >
            <div className="flex items-center gap-3 min-w-0">
              <Avatar name={s.student_name} className="w-11 h-11 text-sm" />
              <div className="min-w-0">
                <p className="text-sm font-bold text-ink break-words">{s.student_name}</p>
                <p className="text-xs text-slate-600">{s.scenario_title}</p>
                {s.student_inactive && <p className="text-[11px] font-semibold text-slate-500">Akun tidak aktif</p>}
              </div>
            </div>
            <p className="text-xs text-ink">
              {s.ended_at ? formatDateTime(s.ended_at) : '-'}
              {s.duration_seconds != null && (
                <span className="block text-slate-600">Durasi {formatDuration(s.duration_seconds)}</span>
              )}
            </p>
            <p className="text-xs text-ink break-words md:text-center">{s.class_name || '-'}</p>
            <ToneBadge equal tone={s.reviewed_by_me ? 'green' : 'amber'} label={s.reviewed_by_me ? 'Sudah dinilai' : 'Perlu tinjauan'} />
            <div>
              <ReviewLink sessionId={s.id} label={`${s.student_name}, ${s.scenario_title}`} />
            </div>
          </li>
        ))}
      </ul>
    </Panel>
  )
}
