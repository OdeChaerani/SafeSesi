import { formatDateTime, formatDuration } from '../../utils/format'
import Button from '../ui/Button'
import { TableSkeleton } from '../ui/Skeleton'
import ToneBadge from '../ui/ToneBadge'

export const SESSION_COLUMNS = 'md:grid-cols-[minmax(0,2fr)_minmax(0,1.3fr)_minmax(0,1fr)_10rem_8rem] md:gap-3'

// Lencana sesi selesai menurut status evaluasinya.
const EVALUATION = {
  none: { tone: 'purple', label: 'Selesai' },
  running: { tone: 'sky', label: 'Sedang dievaluasi' },
  completed: { tone: 'green', label: 'Sudah Dievaluasi' },
  failed: { tone: 'red', label: 'Evaluasi gagal' },
}
const UNFINISHED = { tone: 'red', label: 'Belum selesai' }

const EMPTY = { tone: 'slate', label: 'Tanpa percakapan' } // berakhir otomatis sebelum ada giliran: tidak bisa dievaluasi

// equal: lebar seragam dan rata tengah, untuk kolom Status di tabel.
export function StatusBadge({ status, evaluationStatus, empty = false, equal = false }) {
  if (status === 'completed' && empty) return <ToneBadge {...EMPTY} equal={equal} />
  return <ToneBadge {...(status === 'completed' ? EVALUATION[evaluationStatus] : UNFINISHED)} equal={equal} />
}


// Sesi yang perlu perhatian di dalam satu grup riwayat.
const PENDING = [
  ['red', 'gagal dinilai', (item) => item.status === 'completed' && item.evaluation_status === 'failed'],
  ['purple', 'belum dinilai', (item) => item.status === 'completed' && item.has_turns !== false && item.evaluation_status === 'none'],
  ['red', 'belum selesai', (item) => item.status !== 'completed'],
]

export const SCENARIO_COLUMNS = 'md:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_minmax(0,1.2fr)_8rem] md:gap-3'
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
        {exact && <span className="block">{attempts} percobaan</span>}
        <span className="block">{sessions.length} sesi</span>
      </p>
      <p className="text-xs text-ink">
        {formatDateTime(latest.started_at).split(', ').map((part) => <span key={part} className="block">{part}</span>)}
      </p>
      <ToneBadge equal tone={latest.kind === 'class' ? 'class' : 'solo'} label={kind} />
      <div className="flex flex-col items-start gap-1.5 md:items-center">
        {pending.length === 0 ? (
          <StatusBadge equal status={latest.status} evaluationStatus={latest.evaluation_status} empty={latest.has_turns === false} />
        ) : (
          pending.map(([tone, label, count]) => <ToneBadge equal key={label} tone={tone} label={`${count} ${label}`} />)
        )}
      </div>
      <Button
        variant="outline"
        size="sm"
        aria-label={`Detail ${latest.scenario_title}, ${kind}`}
        onClick={() => onOpen(latest.id)}
        className="min-h-8 justify-center md:w-full"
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
      <ToneBadge equal tone={item.kind === 'class' ? 'class' : 'solo'} label={item.kind === 'class' ? item.class_name || 'Latihan kelas' : 'Mandiri'} />
      <StatusBadge equal status={item.status} evaluationStatus={item.evaluation_status} empty={item.has_turns === false} />
      <Button
        variant="outline"
        size="sm"
        aria-label={`Detail ${item.scenario_title}, ${formatDateTime(item.started_at)}`}
        onClick={() => onOpen(item.id)}
        className="min-h-8 justify-center md:w-full"
      >
        Detail
      </Button>
    </li>
  )
}

const SCENARIO_GRID = 'minmax(0,2fr) minmax(0,1fr) minmax(0,1.2fr) minmax(0,1.2fr) minmax(0,1.2fr) 8rem'
const SESSION_GRID = 'minmax(0,2fr) minmax(0,1.3fr) minmax(0,1fr) 10rem 8rem'

/** Kerangka tabel riwayat. variant 'scenario' = Riwayat (satu baris per skenario), 'session' = Riwayat terbaru di Beranda. */
export function SessionListSkeleton({ rows = 6, variant = 'scenario' }) {
  return (
    <div role="status">
      <span className="sr-only">Memuat riwayat</span>
      {variant === 'session'
        ? <TableSkeleton rows={rows} columns={SESSION_GRID} cells={['identity', 'lines', 'tag', 'tag', 'button']} />
        : <TableSkeleton rows={rows} columns={SCENARIO_GRID} cells={['identity', 'lines', 'lines', 'tag', 'tag', 'button']} />}
    </div>
  )
}
