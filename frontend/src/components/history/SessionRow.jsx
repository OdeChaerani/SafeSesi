import { formatDateTime, formatDuration } from '../../utils/format'
import Avatar from '../ui/Avatar'
import Button from '../ui/Button'

const BADGES = {
  amber: ['bg-amber-50 text-amber-800 border-amber-200/80', 'bg-[#f5b51b]'],
  purple: ['bg-purple-50 text-purple-900 border-purple-200/80', 'bg-[#352f55]'],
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

export function StatusBadge({ status, evaluationStatus }) {
  return <ToneBadge {...(status === 'completed' ? EVALUATION[evaluationStatus] : UNFINISHED)} />
}

function ToneBadge({ tone, label }) {
  const [badge, dot] = BADGES[tone]
  return (
    <span className={`border text-[11px] font-semibold px-2 py-0.5 rounded-full flex items-center gap-1 ${badge}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
      {label}
    </span>
  )
}

// Sesi yang perlu perhatian di dalam satu grup riwayat.
const PENDING = [
  ['red', 'gagal dinilai', (item) => item.status === 'completed' && item.evaluation_status === 'failed'],
  ['purple', 'belum dinilai', (item) => item.status === 'completed' && item.evaluation_status === 'none'],
  ['red', 'belum selesai', (item) => item.status !== 'completed'],
]

/**
 * Semua sesi satu skenario dalam satu konteks (hasil groupByContext, terbaru dulu). Dibuka di sesi terbaru.
 * Tanpa nilai gabungan: hasil tetap dibaca per sesi. exact = false: jumlah percobaan tidak bisa dihitung.
 */
export function ScenarioRow({ sessions, exact, onOpen, delay = 0 }) {
  const [latest] = sessions
  const attempts = new Set(sessions.map((item) => item.rootId)).size
  const details = [
    latest.kind === 'class' ? latest.class_name || 'Latihan kelas' : 'Mandiri',
    exact && `${attempts} percobaan`,
    `${sessions.length} sesi`,
    `terakhir ${formatDateTime(latest.started_at)}`,
  ].filter(Boolean)

  return (
    <li
      style={{ animationDelay: `${delay}ms` }}
      className="ss-fade-up px-4 py-3 hover:bg-slate-50 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3"
    >
      <div className="flex items-center gap-3 min-w-0">
        <Avatar name={latest.client_name || latest.scenario_title || '?'} />
        <div className="flex flex-col min-w-0">
          <span className="text-xs md:text-sm font-bold text-[#1e1a34] truncate">{latest.scenario_title}</span>
          <div className="flex items-center gap-1.5 text-slate-500 text-[11px] flex-wrap mt-0.5">
            <span className="font-medium">{latest.client_name}</span>
            {details.map((detail) => (
              <span key={detail}>· {detail}</span>
            ))}
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 shrink-0 justify-between md:justify-end">
        {PENDING.map(([tone, label, matches]) => {
          const count = sessions.filter(matches).length
          return count > 0 && <ToneBadge key={label} tone={tone} label={`${count} ${label}`} />
        })}
        <Button
          variant="outline"
          size="sm"
          icon="arrow_forward"
          aria-label={`Buka ${latest.scenario_title}, ${details[0]}`}
          onClick={() => onOpen(latest.id)}
          className="min-h-8"
        >
          Buka
        </Button>
      </div>
    </li>
  )
}

/** Satu sesi pada daftar riwayat terbaru. */
export function SessionRow({ item, onOpen, delay = 0 }) {
  const details = [
    formatDateTime(item.started_at),
    item.status === 'completed' && item.duration_seconds != null && `Durasi ${formatDuration(item.duration_seconds)}`,
    item.kind === 'class' && (item.class_name || 'Latihan kelas'),
  ].filter(Boolean)

  return (
    <li
      style={{ animationDelay: `${delay}ms` }}
      className="ss-fade-up px-4 py-3 hover:bg-slate-50 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3"
    >
      <div className="flex items-center gap-3 min-w-0">
        <div className="w-8 h-8 rounded-full bg-[#ede9fe] flex items-center justify-center shrink-0 text-[#352f55]">
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">person</span>
        </div>
        <div className="flex flex-col min-w-0">
          <span className="text-xs md:text-sm font-bold text-[#1e1a34] truncate">{item.scenario_title}</span>
          <div className="flex items-center gap-1.5 text-slate-500 text-[11px] flex-wrap mt-0.5">
            <span className="flex items-center gap-1 font-medium">
              <span className="material-symbols-outlined text-[13px]" aria-hidden="true">account_circle</span>
              {item.client_name}
            </span>
            {details.map((detail) => (
              <span key={detail}>· {detail}</span>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2.5 shrink-0 justify-between md:justify-end">
        <StatusBadge status={item.status} evaluationStatus={item.evaluation_status} />
        <Button
          variant="outline"
          size="sm"
          icon="arrow_forward"
          aria-label={`Detail ${item.scenario_title}, ${formatDateTime(item.started_at)}`}
          onClick={() => onOpen(item.id)}
          className="min-h-8"
        >
          Detail
        </Button>
      </div>
    </li>
  )
}

export function SessionListSkeleton({ rows = 3 }) {
  return (
    <div role="status" className="bg-white rounded-xl border border-slate-100 divide-y divide-slate-100">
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
