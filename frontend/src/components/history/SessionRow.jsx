import { formatDateTime, formatDuration } from '../../utils/format'
import Button from '../ui/Button'

export const SESSION_COLUMNS = 'md:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1fr)_10rem_5rem] md:gap-3'

const BADGES = {
  amber: ['bg-amber-50 text-amber-800 border-amber-200/80', 'bg-accent'],
  purple: ['bg-purple-50 text-purple-900 border-purple-200/80', 'bg-brand'],
  red: ['bg-red-50 text-red-700 border-red-200/80', 'bg-red-600'],
}

// Lencana sesi selesai menurut status evaluasinya.
const EVALUATION = {
  none: { tone: 'purple', label: 'Selesai' },
  running: { tone: 'purple', label: 'Sedang dievaluasi' },
  completed: { tone: 'amber', label: 'Sudah Dievaluasi' },
  failed: { tone: 'red', label: 'Evaluasi gagal' },
}
const UNFINISHED = { tone: 'red', label: 'Belum selesai' }

const EMPTY = { tone: 'red', label: 'Tanpa percakapan' } // berakhir otomatis sebelum ada giliran: tidak bisa dievaluasi

export function StatusBadge({ status, evaluationStatus, empty = false }) {
  if (status === 'completed' && empty) return <ToneBadge {...EMPTY} />
  return <ToneBadge {...(status === 'completed' ? EVALUATION[evaluationStatus] : UNFINISHED)} />
}

function ToneBadge({ tone, label }) {
  const [badge, dot] = BADGES[tone]
  return (
    <span className={`border text-[11px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1 w-fit ${badge}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  )
}

// Sesi yang perlu perhatian di dalam satu grup riwayat.
const PENDING = [
  ['red', 'gagal dinilai', (item) => item.status === 'completed' && item.evaluation_status === 'failed'],
  ['purple', 'belum dinilai', (item) => item.status === 'completed' && item.has_turns !== false && item.evaluation_status === 'none'],
  ['red', 'belum selesai', (item) => item.status !== 'completed'],
]

export const SCENARIO_COLUMNS = 'md:grid-cols-[minmax(0,2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_6rem] md:gap-3'
const ICON_TONES = ['bg-brand-line', 'bg-cream', 'bg-pink-soft']

/**
 * Semua sesi satu skenario dalam satu konteks (hasil groupByContext, terbaru dulu). Dibuka di sesi terbaru.
 * Tanpa nilai gabungan: hasil tetap dibaca per sesi. exact = false: jumlah percobaan tidak bisa dihitung.
 */
export function ScenarioRow({ sessions, exact, onOpen, delay = 0, index = 0 }) {
  const [latest] = sessions
  const attempts = new Set(sessions.map((item) => item.rootId)).size
  const kind = latest.kind === 'class' ? latest.class_name || 'Latihan kelas' : 'Mandiri'
  const pending = PENDING.map(([tone, label, matches]) => [tone, label, sessions.filter(matches).length]).filter(([, , count]) => count > 0)

  return (
    <li
      style={{ animationDelay: `${delay}ms` }}
      className={`ss-fade-up flex flex-col items-start gap-2 md:grid md:items-center ${SCENARIO_COLUMNS} rounded-2xl px-4 py-3 transition duration-200 hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_8px_20px_-8px_rgba(30,26,52,0.25)]`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className={`w-11 h-11 shrink-0 rounded-full flex items-center justify-center text-ink ${ICON_TONES[index % ICON_TONES.length]}`}>
          <span className="material-symbols-outlined !text-[20px]" aria-hidden="true">forum</span>
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold text-ink break-words">{latest.scenario_title}</p>
          <p className="text-xs text-slate-600">{latest.client_name}</p>
        </div>
      </div>
      <p className="text-xs text-ink">
        {formatDateTime(latest.started_at)}
        <span className="block text-slate-600">{[exact && `${attempts} percobaan`, `${sessions.length} sesi`].filter(Boolean).join(' · ')}</span>
      </p>
      <p className="text-xs text-ink break-words">{kind}</p>
      <div className="flex flex-wrap gap-1.5">
        {pending.length === 0 ? (
          <StatusBadge status={latest.status} evaluationStatus={latest.evaluation_status} empty={latest.has_turns === false} />
        ) : (
          pending.map(([tone, label, count]) => <ToneBadge key={label} tone={tone} label={`${count} ${label}`} />)
        )}
      </div>
      <Button
        variant="outline"
        size="sm"
        aria-label={`Detail ${latest.scenario_title}, ${kind}`}
        onClick={() => onOpen(latest.id)}
        className="min-h-8 md:justify-self-end"
      >
        Detail
      </Button>
    </li>
  )
}

/** Satu sesi pada daftar riwayat terbaru: satu kolom di HP, berkolom di layar lebar (SESSION_COLUMNS). */
export function SessionRow({ item, onOpen, delay = 0 }) {
  const duration =
    item.status === 'completed' &&
    item.duration_seconds != null &&
    `Durasi ${formatDuration(item.duration_seconds)}${item.end_reason === 'idle' ? ' · berakhir otomatis (tidak aktif)' : ''}`

  return (
    <li
      style={{ animationDelay: `${delay}ms` }}
      className={`ss-fade-up flex flex-col items-start gap-2 md:grid md:items-center ${SESSION_COLUMNS} rounded-2xl px-4 py-3 transition duration-200 hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_8px_20px_-8px_rgba(30,26,52,0.25)]`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <span className="w-11 h-11 shrink-0 rounded-full bg-cream flex items-center justify-center text-brand">
          <span className="material-symbols-outlined !text-[20px]" aria-hidden="true">forum</span>
        </span>
        <div className="min-w-0">
          <p className="text-sm font-bold text-ink break-words">{item.scenario_title}</p>
          <p className="text-xs text-slate-600">{item.client_name}</p>
        </div>
      </div>
      <p className="text-xs text-ink">
        {formatDateTime(item.started_at)}
        {duration && <span className="block text-slate-600">{duration}</span>}
      </p>
      <p className="text-xs text-ink break-words">{item.kind === 'class' ? item.class_name || 'Latihan kelas' : 'Mandiri'}</p>
      <StatusBadge status={item.status} evaluationStatus={item.evaluation_status} empty={item.has_turns === false} />
      <Button
        variant="outline"
        size="sm"
        aria-label={`Detail ${item.scenario_title}, ${formatDateTime(item.started_at)}`}
        onClick={() => onOpen(item.id)}
        className="min-h-8 md:justify-self-end"
      >
        Detail
      </Button>
    </li>
  )
}

export function SessionListSkeleton({ rows = 3 }) {
  return (
    <div role="status" className="bg-white rounded-xl border border-slate-200 divide-y divide-slate-100">
      <span className="sr-only">Memuat riwayat</span>
      {Array.from({ length: rows }, (_, key) => (
        <div key={key} className="h-16 px-4 flex items-center gap-3">
          <span className="ss-skeleton w-8 h-8 rounded-full" />
          <span className="flex-1 space-y-2">
            <span className="ss-skeleton block h-3 w-1/2 rounded" />
            <span className="ss-skeleton block h-2.5 w-1/3 rounded" />
          </span>
        </div>
      ))}
    </div>
  )
}
