import { formatDateTime, formatDuration } from '../../utils/format'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import Collapse from '../ui/Collapse'
import PrivacyNote from './PrivacyNote'
import Panel from '../ui/Panel'

const MODES = [
  { value: 'new', label: 'Dari awal' },
  { value: 'continue', label: 'Lanjutkan' },
]

/** Pilihan dua tombol (radio asli, jadi bisa dipakai dengan panah keyboard). */
function ModeSwitch({ mode, onChange, canContinue, canStartNew }) {
  return (
    <fieldset className="grid grid-cols-2 gap-1 p-1 rounded-full bg-slate-100">
      <legend className="sr-only">Mode latihan</legend>
      {MODES.map(({ value, label }) => {
        const disabled = value === 'continue' ? !canContinue : !canStartNew
        return (
          <label
            key={value}
            className={`min-h-8 flex items-center justify-center rounded-full text-xs font-bold transition focus-within:ring-2 focus-within:ring-brand ${
              disabled ? 'text-slate-400 cursor-not-allowed' : 'cursor-pointer'
            } ${mode === value ? 'bg-brand text-white' : disabled ? '' : 'text-slate-600 hover:text-ink'}`}
          >
            <input
              type="radio"
              name="mode-sesi"
              value={value}
              checked={mode === value}
              disabled={disabled}
              onChange={() => onChange(value)}
              className="sr-only"
            />
            {label}
          </label>
        )
      })}
    </fieldset>
  )
}

function sessionMeta(item) {
  return [
    formatDateTime(item.started_at),
    item.duration_seconds != null && formatDuration(item.duration_seconds),
    item.end_reason === 'idle' && 'berakhir otomatis',
  ]
    .filter(Boolean)
    .join(' · ')
}

/**
 * Sesi yang bisa dilanjutkan, dikelompokkan per percobaan. Di tiap percobaan sesi diurutkan dari yang pertama;
 * hanya sesi terakhirnya yang bisa dipilih, sesi sebelumnya tampil redup sebagai konteks.
 * all = seluruh sesi bernomor pada konteks ini; continuable = yang boleh dipilih (terbaru dulu).
 */
function SessionList({ all, continuable, selectedId, onSelect, onOpenFeedback, requiredSessions }) {
  const pickable = new Set(continuable.map((item) => item.id))
  const attempts = new Map()
  for (const item of [...all].reverse()) {
    if (item.has_turns === false) continue // sesi kosong tidak ditampilkan
    attempts.set(item.rootId, [...(attempts.get(item.rootId) ?? []), item])
  }
  const groups = [...attempts.values()].filter((sessions) => pickable.has(sessions.at(-1).id))
  const hidden = new Set(all.filter((item) => !attempts.has(item.rootId)).map((item) => item.rootId)).size // percobaan yang semuanya kosong

  return (
    <fieldset>
      <legend className="sr-only">Sesi yang dapat dilanjutkan</legend>
      <div className="flex flex-col gap-2 max-h-56 overflow-y-auto p-0.5">
        {groups.map((sessions, index) => (
          <div key={sessions[0].rootId}>
            <p className="flex items-center justify-between gap-2 text-xs font-semibold text-ink mb-1.5">
              <span>
                Percobaan {sessions[0].attempt}
                {requiredSessions != null && (
                  <span className="font-normal text-slate-600">
                    {' '}· {Math.min(sessions.filter((item) => item.status === 'completed').length, requiredSessions)} dari {requiredSessions} sesi
                  </span>
                )}
              </span>
              {index === 0 && <Badge>Terbaru</Badge>}
            </p>
            <div className="ml-2 pl-3 border-l-2 border-slate-200 flex flex-col gap-1.5">
              {sessions.map((item) =>
                pickable.has(item.id) ? (
                  <label
                    key={item.id}
                    className={`flex items-start gap-2.5 px-2.5 py-2 rounded-lg border cursor-pointer transition focus-within:ring-2 focus-within:ring-brand ${
                      selectedId === item.id ? 'border-brand bg-surface-container-low' : 'border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    <input
                      type="radio"
                      name="sesi-induk"
                      checked={selectedId === item.id}
                      onChange={() => onSelect(item.id)}
                      className="mt-0.5 w-3.5 h-3.5 accent-brand"
                    />
                    <span className="flex-1 min-w-0">
                      <span className="block text-xs font-bold text-ink">Sesi {item.number}</span>
                      <span className="block text-[11px] text-slate-600">{sessionMeta(item)}</span>
                    </span>
                  </label>
                ) : (
                  <p key={item.id} className="px-2.5 flex flex-wrap items-center justify-between gap-x-2 text-[11px] text-slate-500">
                    <span>Sesi {item.number} · {sessionMeta(item)}</span>
                    <button type="button" onClick={() => onOpenFeedback(item.id)} className="font-bold text-brand hover:underline cursor-pointer">
                      Lihat evaluasi
                    </button>
                  </p>
                ),
              )}
            </div>
          </div>
        ))}
      </div>
      {hidden > 0 && <p className="mt-1.5 text-[11px] text-slate-500">Sesi tanpa percakapan tidak dapat dilanjutkan.</p>}
    </fieldset>
  )
}

/**
 * Pilihan mode, sesi yang dilanjutkan, privasi, dan tombol mulai.
 * history = hasil useRequest riwayat pada konteks ini; continuable = sesi terakhir tiap percobaan yang
 * sudah selesai (terbaru dulu).
 */
export default function SessionActionCard({
  className,
  history,
  continuable,
  mode,
  onModeChange,
  parentId,
  onParentChange,
  activeSessionId,
  onResume,
  onStart,
  isStarting,
  idleMinutes,
  onOpenFeedback,
  rules,
  startBlocked,
}) {
  const canContinue = continuable.length > 0

  let hint =
    mode === 'continue' ? 'Hanya sesi terakhir tiap percobaan yang bisa dilanjutkan.' : 'Dari kondisi awal skenario.'
  if (history.data === undefined) hint = history.error ? 'Riwayat sesi belum bisa dimuat.' : 'Memeriksa riwayat sesi...'
  else if (!canContinue) hint = 'Belum ada sesi yang bisa dilanjutkan.'
  const exhausted = rules !== null && rules !== undefined && rules.used >= rules.max

  return (
    <Panel as="section" round="2xl" aria-labelledby="mulai-latihan" className="ss-fade-up p-5 flex flex-col gap-3 lg:flex-1">
      {/* Bagian di atas tombol mulai; sasaran langkah baca pada pengenalan. */}
      <div data-tour="briefing-aksi-isi" className="flex flex-col gap-3">
        <h2 id="mulai-latihan" className="text-lg font-bold font-display text-ink">Mulai latihan</h2>

        {activeSessionId && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-col gap-2">
            <p className="text-xs text-amber-900">Sesi skenario ini masih berjalan. Bila tidak ada pesan terkirim selama {idleMinutes} menit, sesi berakhir otomatis.</p>
            <Button variant="outline" size="sm" icon="play_circle" className="min-h-10" onClick={() => onResume(activeSessionId)}>
              Lanjutkan yang tadi
            </Button>
          </div>
        )}

        {rules && (
          <div className={`rounded-xl border p-3 text-xs ${exhausted ? 'bg-amber-50 border-amber-200 text-amber-900' : 'bg-brand-faint border-transparent text-ink'}`}>
            <p>
              <b>Percobaan terpakai: {rules.used} dari {rules.max}.</b> Satu percobaan terdiri dari {rules.sessions} sesi
              {rules.sessions > 1 ? ' (sesi pertama, lalu sesi lanjutan sampai jumlah itu terpenuhi).' : '.'}
            </p>
            {exhausted && (
              <p className="mt-1">
                {canContinue
                  ? 'Batas percobaan habis, jadi tidak bisa mulai dari awal lagi. Sesi lanjutan masih bisa dibuat sampai jumlah sesinya terpenuhi.'
                  : 'Batas percobaan habis. Hubungi dosen bila perlu kesempatan tambahan.'}
              </p>
            )}
          </div>
        )}
        <ModeSwitch mode={mode} onChange={onModeChange} canContinue={canContinue} canStartNew={!exhausted} />
        <p className="text-[11px] text-slate-600">{hint}</p>

        {history.error && history.data === undefined && (
          <Button variant="ghost" size="sm" icon="refresh" className="min-h-10" onClick={history.reload}>
            Muat ulang riwayat
          </Button>
        )}

        <Collapse open={mode === 'continue' && canContinue}>
          <SessionList all={history.data ?? []} continuable={continuable} selectedId={parentId} onSelect={onParentChange} onOpenFeedback={onOpenFeedback} requiredSessions={rules?.sessions} />
        </Collapse>

        <PrivacyNote isClass={Boolean(className)} idleMinutes={idleMinutes} />
      </div>

      <div data-tour="briefing-mulai" className="hidden lg:block mt-auto">
        <Button size="sm" iconRight="play_arrow" loading={isStarting} disabled={startBlocked} onClick={onStart} className="w-full min-h-11">
          {isStarting ? 'Menyiapkan sesi...' : mode === 'continue' ? 'Lanjutkan sesi' : 'Mulai sesi'}
        </Button>
      </div>
    </Panel>
  )
}
