import Paged from '../../components/ui/Paged'
import { useCallback, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { EmptyState, ErrorState, LoadingText } from '../../components/dashboard/SectionState'
import { EvaluationBadge, ReviewLink, ReviewStatus } from '../../components/lecturer/ReviewList'
import { avatarThumb } from '../../components/simulation/avatarModels'
import Avatar from '../../components/ui/Avatar'
import UserAvatar from '../../components/ui/UserAvatar'
import BackLink from '../../components/ui/BackLink'
import Badge from '../../components/ui/Badge'
import OverrideDialog from '../../components/lecturer/OverrideDialog'
import Button from '../../components/ui/Button'
import { useRequest } from '../../hooks/useRequest'
import { useToasts } from '../../hooks/useToasts'
import { getLecturerClass, listActivitySessions, listOverrides } from '../../services/lecturer'
import { formatDateTime, formatDuration, formatScore } from '../../utils/format'
import { activityStudents, completedStudents, filterActivityStudents, formatMeasure, gradingSummary, overrideReasons, PROGRESS_LABELS } from '../../utils/lecturer'
import SearchInput from '../../components/ui/SearchInput'
import Select from '../../components/ui/Select'
import HeroBand from '../../components/ui/HeroBand'
import Panel from '../../components/ui/Panel'

function SessionRow({ session, studentName, title }) {
  return (
    <li className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-3 py-2.5 rounded-lg border border-slate-100 bg-white">
      <div className="min-w-[8rem]">
        <p className="text-xs font-bold text-ink">Sesi {session.number}</p>
        <p className="text-[11px] text-slate-600">
          {session.ended_at ? formatDateTime(session.ended_at) : '-'}
          {session.duration_seconds != null && ` · ${formatDuration(session.duration_seconds)}`}
        </p>
      </div>
      <EvaluationBadge status={session.evaluation_status} />
      <p className="text-[11px] text-slate-700">
        R:Q <b>{formatMeasure(session.reflection_question_ratio)}</b> · %CR <b>{formatMeasure(session.pct_cr, '%')}</b>
      </p>
      <div className="min-w-[8rem]"><ReviewStatus session={session} /></div>
      <div className="ml-auto"><ReviewLink sessionId={session.id} label={`${studentName}, ${title}, sesi ${session.number}`} /></div>
    </li>
  )
}

function AttemptBlock({ attempt, required, open, studentName, title }) {
  const count = attempt.sessions.length
  return (
    <details open={open} className="group/attempt rounded-xl border border-slate-200 bg-slate-50/60">
      <summary className="flex flex-wrap items-center gap-2 px-3 py-2 cursor-pointer list-none text-xs font-semibold text-ink">
        <span className="material-symbols-outlined !text-[18px] text-slate-500 transition group-open/attempt:rotate-90" aria-hidden="true">chevron_right</span>
        Percobaan {attempt.attempt}
        <span className="font-normal text-slate-600">· {Math.min(count, required)} dari {required} sesi</span>
        <Badge variant={attempt.complete ? 'success' : 'warning'}>{attempt.complete ? 'Lengkap' : 'Belum lengkap'}</Badge>
        {attempt.graded && <Badge variant="primary">Dinilai</Badge>}
      </summary>
      <ul className="flex flex-col gap-1.5 px-3 pb-3 pt-1">
        {attempt.sessions.map((session) => <SessionRow key={session.id} session={session} studentName={studentName} title={title} />)}
      </ul>
    </details>
  )
}

function OverrideNote({ override }) {
  const parts = [override.due_at && `tenggat ${formatDateTime(override.due_at)}`, override.max_attempts && `maks. ${override.max_attempts} percobaan`].filter(Boolean)
  return (
    <p className="text-xs text-slate-700">
      <b className="text-ink">Pengaturan khusus:</b> {parts.join(' · ')}
      {override.reason && <span className="block text-[11px] text-slate-600">Alasan: {override.reason}</span>}
    </p>
  )
}

function StudentBlock({ entry, scenario, override, onOverride }) {
  const progress = PROGRESS_LABELS[entry.status]
  const reasons = overrideReasons(entry, scenario, override)
  return (
    <li>
      <details className="group/student">
        <summary className="flex flex-wrap items-center gap-x-4 gap-y-1.5 px-4 py-3 cursor-pointer list-none hover:bg-slate-50 rounded-xl">
          <span className="material-symbols-outlined !text-[20px] text-slate-500 transition group-open/student:rotate-90" aria-hidden="true">chevron_right</span>
          <UserAvatar user={{ id: entry.studentId, name: entry.name, photo_v: entry.photo_v }} className="w-8 h-8 text-xs" />
          <span className="min-w-[10rem] flex-1">
            <span className="block text-sm font-bold text-ink">{entry.name}</span>
            <span className="block text-[11px] text-slate-600">
              {entry.npm || '-'}
              {entry.leftClass && (entry.inactive ? ' · akun tidak aktif' : ' · tidak lagi di kelas')}
            </span>
          </span>
          <span className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full ${progress.className}`}>{progress.text}</span>
          {override && <Badge icon="more_time">Ada pengaturan khusus</Badge>}
          {entry.sessionCount > 0 && (
            <>
              <span className="text-[11px] text-slate-600">{entry.attempts.length} percobaan · {entry.sessionCount} sesi</span>
              {entry.myScore != null ? <Badge variant="success">Nilai: {formatScore(entry.myScore)}</Badge> : <Badge variant="warning">Belum dinilai</Badge>}
              {entry.reviewerCount > 1 && entry.average != null && <span className="text-[11px] text-slate-600">Rata-rata dosen: <b>{formatScore(entry.average)}</b></span>}
            </>
          )}
        </summary>
        <div className="flex flex-col gap-2 px-4 pb-4 pl-12">
          {(reasons.length > 0 || override) && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
              {override && <OverrideNote override={override} />}
              {reasons.map((reason) => <Badge key={reason} variant="warning">{reason}</Badge>)}
              <Button variant="outline" size="sm" icon="more_time" className="min-h-8" onClick={() => onOverride(entry)}>
                {override ? 'Ubah pengaturan khusus' : 'Atur khusus'}
              </Button>
            </div>
          )}
          {entry.attempts.length === 0 ? (
            <p className="text-xs text-slate-600">Belum ada sesi selesai yang berisi percakapan.</p>
          ) : (
            entry.attempts.map((attempt, index) => (
              <AttemptBlock key={attempt.attempt} attempt={attempt} required={scenario.required_sessions} open={index === 0} studentName={entry.name} title={scenario.title} />
            ))
          )}
        </div>
      </details>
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

  const body = () => {
    if (data === undefined) {
      if (!error) return <LoadingText>Memuat latihan...</LoadingText>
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
            <h1 className="text-xl md:text-2xl font-bold font-display text-ink break-words">{scenario.title}</h1>
            <p className="text-xs text-slate-700">Kelas {klass.class_info.name}{scenario.client_name && ` · Klien: ${scenario.client_name}`}</p>
          </HeroBand>
          <dl className="grid grid-cols-2 lg:grid-cols-4 gap-x-6 gap-y-4 p-4">
            {[
              ['Tenggat', scenario.due_at ? formatDateTime(scenario.due_at) : 'Tanpa tenggat', scenario.due_at && scenario.lock_after_due ? 'Dikunci setelah tenggat' : ''],
              ['Aturan', `${scenario.max_attempts} percobaan`, `${scenario.required_sessions} sesi per percobaan`],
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

        <Panel round="2xl" data-tour="dosen-aktivitas-daftar">
          <div role="search" className="flex flex-col md:flex-row gap-2 p-3 border-b border-slate-100">
            <SearchInput className="flex-1" value={search} onChange={(v) => update('cari', v)} placeholder="Cari nama atau NPM" label="Cari mahasiswa" />
            <Select className="!h-11 !rounded-full" value={filter} onChange={(e) => update('filter', e.target.value)} aria-label="Filter mahasiswa">
              <option value="">Semua mahasiswa</option>
              <option value="pending">Perlu tinjauan</option>
              <option value="incomplete">Evaluasi belum selesai</option>
              <option value="completed">Selesai</option>
              <option value="in_progress">Sedang berjalan</option>
              <option value="not_started">Belum dimulai</option>
            </Select>
          </div>
          <p aria-live="polite" className="sr-only">{shown.length} mahasiswa ditampilkan</p>
          {shown.length === 0 ? (
            <p className="p-6 text-sm text-slate-600">{entries.length === 0 ? 'Belum ada mahasiswa di kelas ini.' : 'Tidak ada yang cocok dengan pencarian atau filter.'}</p>
          ) : (
            <Paged items={shown} noun="mahasiswa" resetKey={`${search}|${filter}`}>{(visible) => (
              <ul className="flex flex-col gap-1 p-1">
                {visible.map((entry) => <StudentBlock key={entry.key} entry={entry} scenario={scenario} override={overrideOf(entry.studentId)} onOverride={setDialog} />)}
              </ul>
            )}</Paged>
          )}
        </Panel>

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
      <BackLink to={`/dosen/kelas/${classId}`} />
      {body()}
    </div>
  )
}
