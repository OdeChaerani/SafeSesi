import Paged from '../../components/ui/Paged'
import { useCallback, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { EmptyState, ErrorState } from '../../components/ui/SectionState'
import { ReviewLink } from '../../components/lecturer/ReviewList'
import { avatarThumb } from '../../utils/avatarModels'
import Avatar from '../../components/ui/Avatar'
import UserAvatar from '../../components/ui/UserAvatar'
import BackLink from '../../components/ui/BackLink'
import ToneBadge from '../../components/ui/ToneBadge'
import BulkOverrideDialog from '../../components/lecturer/BulkOverrideDialog'
import OverrideDialog from '../../components/lecturer/OverrideDialog'
import RecapDialog from '../../components/lecturer/RecapDialog'
import Button from '../../components/ui/Button'
import { useRequest } from '../../hooks/useRequest'
import { useToasts } from '../../hooks/useToasts'
import { getLecturerClass, listActivitySessions, listOverrides } from '../../services/lecturer'
import { formatDateTime, formatScore } from '../../utils/format'
import { activityStudents, completedStudents, filterActivityStudents, gradingSummary, PROGRESS_LABELS } from '../../utils/lecturer'
import SearchInput from '../../components/ui/SearchInput'
import Select from '../../components/ui/Select'
import HeroBand from '../../components/ui/HeroBand'
import Panel from '../../components/ui/Panel'
import { HeroSkeleton, SkeletonShell, TableSkeleton, ToolbarSkeleton } from '../../components/ui/Skeleton'
const COLUMNS = 'md:grid-cols-[minmax(0,2.2fr)_minmax(0,1.2fr)_minmax(0,0.9fr)_minmax(0,1.6fr)_minmax(0,1fr)_8rem] md:gap-3'

function OverrideNote({ override }) {
  const parts = [override.due_at && `tenggat ${formatDateTime(override.due_at)}`, override.max_attempts && `maks. ${override.max_attempts} percobaan`].filter(Boolean)
  return (
    <p className="text-[11px] text-slate-700">
      <b className="text-ink">Pengaturan khusus:</b> {parts.join(' · ')}
      {override.reason && <span className="block text-slate-600">Alasan: {override.reason}</span>}
    </p>
  )
}

// Satu mahasiswa: Tinjau membuka sesi terakhirnya; sesi dan percobaan lain dipilih di halaman evaluasi.
function StudentRow({ entry, override, onOverride, delay }) {
  const progress = PROGRESS_LABELS[entry.status]
  const latest = entry.attempts[0]?.sessions.at(-1)
  const attemptsText = override || entry.attempts.length > 1 ? `${entry.attempts.length} percobaan · ` : ''
  return (
    <li
      style={{ animationDelay: `${delay}ms` }}
      className={`ss-fade-up flex flex-col items-start gap-2 md:grid md:items-center ${COLUMNS} rounded-2xl px-4 py-3 transition duration-200 hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_8px_20px_-8px_rgba(30,26,52,0.25)]`}
    >
      <div className="flex items-center gap-3 min-w-0">
        <UserAvatar user={{ id: entry.studentId, name: entry.name, photo_v: entry.photo_v }} className="w-11 h-11 text-sm" />
        <div className="min-w-0">
          <p className="text-sm font-bold text-ink break-words">{entry.name}</p>
          <p className="text-xs text-slate-600">
            {entry.npm || '-'}
            {entry.leftClass && (entry.inactive ? ' · akun tidak aktif' : ' · tidak lagi di kelas')}
          </p>
          {override && <div className="mt-1"><OverrideNote override={override} /></div>}
        </div>
      </div>
      <p className="text-xs text-ink">
        {latest ? formatDateTime(latest.ended_at) : '-'}
      </p>
      <p className="text-xs text-ink md:text-center">{entry.sessionCount > 0 ? `${attemptsText}${entry.sessionCount} sesi` : '-'}</p>
      <div className="flex flex-col items-start gap-1.5 md:items-center">
        <ToneBadge equal tone={progress.tone} label={`${progress.text}${entry.status === 'completed' ? ` (${entry.sessionCount})` : ''}`} />
        {entry.needsReview && <ToneBadge equal tone="amber" label={`Perlu tinjauan (${entry.sessionCount})`} />}
      </div>
      <p className="text-xs text-ink md:text-center">
        {entry.myScore != null ? <b>{formatScore(entry.myScore)}</b> : <span className="text-slate-600">{entry.sessionCount > 0 ? 'Belum dinilai' : '-'}</span>}
        {entry.reviewerCount > 1 && entry.average != null && <span className="block text-slate-600">Rata-rata dosen: <b>{formatScore(entry.average)}</b></span>}
      </p>
      <div className="flex flex-col items-start gap-1.5 md:items-stretch">
        {latest && <ReviewLink sessionId={latest.id} label={entry.name} />}
        {override && (
          <Button variant="ghost" size="sm" icon="more_time" className="min-h-8 whitespace-nowrap" onClick={() => onOverride(entry)}>
            Ubah khusus
          </Button>
        )}
      </div>
    </li>
  )
}

// Mahasiswa pada satu latihan kelas. Sesi yang sedang berjalan hanya tampil sebagai status.
export default function LecturerActivityPage() {
  const { classId, scenarioId } = useParams()
  // Pencarian dan filter disimpan di URL.
  const [params, setParams] = useSearchParams()
  const search = params.get('cari') ?? ''
  const filter = params.get('filter') ?? ''
  const update = (key, value) => {
    const next = new URLSearchParams(params)
    if (value) next.set(key, value)
    else next.delete(key)
    setParams(next, { replace: true })
  }
  // shortcut: seluruh baris dimuat lalu difilter di browser; beralih ke paginasi server bila satu latihan berisi ribuan sesi.
  const load = useCallback(
    () =>
      Promise.all([getLecturerClass(classId), listActivitySessions(classId, scenarioId), listOverrides(classId, scenarioId)]).then(([klass, sessions, overrides]) => ({ klass, sessions, overrides })),
    [classId, scenarioId],
  )
  const { data, error, reload } = useRequest(load)
  const { addToast } = useToasts()
  const [dialog, setDialog] = useState(null) // mahasiswa yang sedang diberi pengaturan khusus
  const [bulk, setBulk] = useState(false) // dialog pengaturan khusus untuk beberapa mahasiswa
  const [exporting, setExporting] = useState(false) // dialog unduh rekap nilai

  const body = () => {
    if (data === undefined) {
      if (!error) return <SkeletonShell label="Memuat latihan"><HeroSkeleton stats={4} /><ToolbarSkeleton select /><TableSkeleton columns="minmax(0,2.2fr) minmax(0,1.2fr) minmax(0,0.9fr) minmax(0,1.6fr) minmax(0,1fr) 8rem" cells={['identity', 'lines', 'value', 'tag', 'value', 'button']} /></SkeletonShell>
      if (error.status === 403 || error.status === 404) {
        return <EmptyState icon="school" title="Kelas tidak ditemukan">Kelas ini tidak ada, sudah nonaktif, atau bukan kelas yang diampu.</EmptyState>
      }
      return <ErrorState message={`Latihan belum bisa dimuat. ${error.message}`} onRetry={reload} />
    }
    const { klass, sessions, overrides } = data
    const overrideOf = (studentId) => overrides.find((o) => o.student_id === studentId)
    const scenario = klass.scenarios.find((s) => String(s.id) === scenarioId)
    if (!scenario) return <EmptyState icon="assignment" title="Latihan tidak ditemukan">Skenario ini tidak ditugaskan ke kelas ini.</EmptyState>
    const entries = activityStudents(klass.students, scenario, sessions)
    const shown = filterActivityStudents(entries, search, filter)
    const grading = gradingSummary(entries)
    return (
      <>
        <Panel as="header" round="2xl" data-tour="dosen-aktivitas-header" className="ss-fade-up overflow-hidden">
          <HeroBand
            media={<Avatar name={scenario.client_name || scenario.title} src={avatarThumb(scenario.client_avatar_file, scenario.client_gender)} className="w-20 h-20 text-lg ring-4 ring-white shadow-sm" />}
          >
            <p className="text-[11px] font-semibold text-brand">Latihan {klass.scenarios.findIndex((s) => s.id === scenario.id) + 1}</p>
            <h1 className="text-xl md:text-2xl font-bold font-display text-ink break-words">{scenario.title}</h1>
            <p className="text-xs text-slate-700">Kelas {klass.class_info.name}{scenario.client_name && ` · Klien: ${scenario.client_name}`}</p>
          </HeroBand>
          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 p-4">
            {[
              ['Tenggat', scenario.due_at ? formatDateTime(scenario.due_at) : 'Tanpa tenggat', scenario.due_at && scenario.lock_after_due ? 'Dikunci setelah tenggat' : ''],
              ['Aturan', `${scenario.required_sessions} sesi`, 'per percobaan'],
              ['Selesai', `${completedStudents(klass.students, scenario.id)} dari ${klass.students.length}`, 'mahasiswa'],
              ['Sudah dinilai', `${grading.graded} dari ${grading.total}`, grading.average != null ? `rata-rata ${formatScore(grading.average)}` : 'mahasiswa'],
            ].map(([term, value, note]) => (
              <div key={term}>
                <dt className="text-[11px] text-slate-600">{term}</dt>
                <dd className="text-sm font-bold text-ink">{value}</dd>
                {note && <dd className="text-[11px] text-slate-600">{note}</dd>}
              </div>
            ))}
          </dl>
        </Panel>

        <div data-tour="dosen-aktivitas-daftar" className="flex flex-col gap-3">
          <div role="search" className="flex flex-col sm:flex-row sm:items-center gap-2">
            <SearchInput className="flex-1" value={search} onChange={(v) => update('cari', v)} placeholder="Cari nama atau NPM" label="Cari mahasiswa" />
            <Select className="!h-11 !rounded-full" value={filter} onChange={(e) => update('filter', e.target.value)} aria-label="Filter mahasiswa">
              <option value="">Semua mahasiswa</option>
              <option value="pending">Perlu tinjauan</option>
              <option value="completed">Selesai</option>
              <option value="in_progress">Sedang berjalan</option>
              <option value="not_started">Belum dimulai</option>
            </Select>
            <Button data-tour="dosen-aktivitas-unduh" variant="outline" icon="download" className="min-h-11 shrink-0" onClick={() => setExporting(true)}>
              Unduh rekap
            </Button>
            <Button data-tour="dosen-aktivitas-khusus" icon="groups" className="min-h-11 shrink-0" onClick={() => setBulk(true)}>
              Atur khusus
            </Button>
          </div>
          <Panel round="2xl">
          {/* Judul kolom hanya hiasan visual; tiap baris sudah terbaca utuh oleh pembaca layar. */}
          <div aria-hidden="true" className={`hidden md:grid ${COLUMNS} px-5 py-3 rounded-t-2xl border-b border-slate-200 bg-brand-soft text-xs font-semibold text-brand text-center`}>
            <span className="text-left">Mahasiswa</span>
            <span className="text-left">Sesi terakhir</span>
            <span>Jumlah sesi</span>
            <span>Status</span>
            <span>Nilai</span>
            <span>Aksi</span>
          </div>
          <p aria-live="polite" className="sr-only">{shown.length} mahasiswa ditampilkan</p>
          {shown.length === 0 ? (
            <p className="p-6 text-sm text-slate-600">{entries.length === 0 ? 'Belum ada mahasiswa di kelas ini.' : 'Tidak ada yang cocok dengan pencarian atau filter.'}</p>
          ) : (
            <Paged items={shown} noun="mahasiswa" resetKey={`${search}|${filter}`}>{(visible) => (
              <ul className="flex flex-col gap-1 p-1">
                {visible.map((entry, index) => <StudentRow key={entry.key} entry={entry} override={overrideOf(entry.studentId)} onOverride={setDialog} delay={index * 40} />)}
              </ul>
            )}</Paged>
          )}
        </Panel>
        </div>

        {exporting && <RecapDialog classId={classId} scenarioId={scenario.id} onClose={() => setExporting(false)} />}
        {bulk && (
          <BulkOverrideDialog
            classId={classId}
            scenario={scenario}
            students={entries.filter((entry) => !entry.leftClass)}
            overrides={overrides}
            onClose={() => setBulk(false)}
            onSaved={(count) => { setBulk(false); addToast('success', `Pengaturan khusus tersimpan untuk ${count} mahasiswa.`); reload() }}
          />
        )}

        {dialog && (
          <OverrideDialog
            classId={classId}
            scenario={scenario}
            student={dialog}
            existing={overrideOf(dialog.studentId)}
            onClose={() => setDialog(null)}
            onSaved={() => { setDialog(null); addToast('success', 'Pengaturan khusus tersimpan.'); reload() }}
            onRemoved={() => { setDialog(null); addToast('success', 'Pengaturan khusus dicabut.'); reload() }}
          />
        )}
      </>
    )
  }

  return (
    <div className="flex flex-col gap-3 w-full -my-2">
      <BackLink to={`/dosen/kelas/${classId}`} data-tour="dosen-aktivitas-kembali" />
      {body()}
    </div>
  )
}
