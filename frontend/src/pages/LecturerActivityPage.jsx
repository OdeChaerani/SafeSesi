import { useCallback } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { EmptyState, ErrorState } from '../components/dashboard/SectionState'
import DashboardLayout from '../components/layout/DashboardLayout'
import { EvaluationBadge, ReviewLink, ReviewStatus } from '../components/lecturer/ReviewList'
import BackLink from '../components/ui/BackLink'
import { useRequest } from '../hooks/useRequest'
import { getLecturerClass, listActivitySessions } from '../services/lecturer'
import { formatDateTime } from '../utils/format'
import { activityRows, completedStudents, filterActivityRows, formatMeasure, PROGRESS_LABELS } from '../utils/lecturer'

const controlClass =
  'h-9 px-3 bg-slate-50 text-[#1e1a34] text-xs rounded-xl border border-slate-300 outline-none transition focus:bg-white focus:border-[#352f55] focus:ring-2 focus:ring-[#352f55]/40'
const HEADERS = ['Mahasiswa', 'Status', 'Selesai', 'Evaluasi', 'R:Q', '%CR', 'Tinjauan']

function Row({ row, title }) {
  const { session } = row
  return (
    <tr className="hover:bg-slate-50">
      <th scope="row" className="px-3 py-3 text-left">
        <span className="font-semibold text-[#1e1a34]">{row.name}</span>
        <span className="block text-[11px] font-normal text-slate-600">
          {row.npm || '-'}
          {row.leftClass && ' · tidak lagi di kelas'}
        </span>
      </th>
      <td className="px-3 py-3">
        <span className={`inline-block text-[11px] font-semibold px-2 py-0.5 rounded-full ${PROGRESS_LABELS[row.status].className}`}>
          {PROGRESS_LABELS[row.status].text}
        </span>
      </td>
      <td className="px-3 py-3 text-slate-700">{session?.ended_at ? formatDateTime(session.ended_at) : '-'}</td>
      <td className="px-3 py-3">{session ? <EvaluationBadge status={session.evaluation_status} /> : '-'}</td>
      <td className="px-3 py-3 text-slate-700">{formatMeasure(session?.reflection_question_ratio)}</td>
      <td className="px-3 py-3 text-slate-700">{formatMeasure(session?.pct_cr, '%')}</td>
      <td className="px-3 py-3">{session ? <ReviewStatus session={session} /> : '-'}</td>
      <td className="px-3 py-3 text-right">{session && <ReviewLink sessionId={session.id} label={`${row.name}, ${title}`} />}</td>
    </tr>
  )
}

// Mahasiswa pada satu latihan kelas. Sesi yang sedang berjalan hanya tampil sebagai status.
export default function LecturerActivityPage({ user, onLogout }) {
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
    () => Promise.all([getLecturerClass(classId), listActivitySessions(classId, scenarioId)]).then(([klass, sessions]) => ({ klass, sessions })),
    [classId, scenarioId],
  )
  const { data, error, reload } = useRequest(load)

  const body = () => {
    if (data === undefined) {
      if (!error) return <p role="status" className="text-sm text-[#e6deff]">Memuat latihan...</p>
      if (error.status === 403 || error.status === 404) {
        return <EmptyState icon="school" title="Kelas tidak ditemukan">Kelas ini tidak ada, sudah nonaktif, atau bukan kelas yang kamu ampu.</EmptyState>
      }
      return <ErrorState message={`Latihan belum bisa dimuat. ${error.message}`} onRetry={reload} />
    }
    const { klass, sessions } = data
    const scenario = klass.scenarios.find((s) => String(s.id) === scenarioId)
    if (!scenario) return <EmptyState icon="assignment" title="Latihan tidak ditemukan">Skenario ini tidak ditugaskan ke kelas ini.</EmptyState>
    const rows = activityRows(klass.students, scenario.id, sessions)
    const shown = filterActivityRows(rows, search, filter)
    return (
      <>
        <div className="text-white">
          <h1 className="text-xl font-bold font-display">{scenario.title}</h1>
          <p className="text-xs text-[#e6deff]">
            {klass.class_info.name} · {scenario.due_at ? `Tenggat ${formatDateTime(scenario.due_at)}${scenario.lock_after_due ? ' (dikunci)' : ''}` : 'Tanpa tenggat'} ·{' '}
            {completedStudents(klass.students, scenario.id)} dari {klass.students.length} mahasiswa selesai
          </p>
        </div>

        <div className="bg-white rounded-2xl shadow-xs border border-slate-100">
          <div role="search" className="flex flex-col md:flex-row gap-2 p-3 border-b border-slate-100">
            <input type="search" value={search} onChange={(e) => update('cari', e.target.value)} maxLength={100} placeholder="Cari nama atau NPM" aria-label="Cari mahasiswa" className={`${controlClass} flex-1`} />
            <select value={filter} onChange={(e) => update('filter', e.target.value)} aria-label="Filter mahasiswa" className={controlClass}>
              <option value="">Semua mahasiswa</option>
              <option value="pending">Perlu tinjauan</option>
              <option value="incomplete">Evaluasi belum selesai</option>
              <option value="completed">Selesai</option>
              <option value="in_progress">Sedang berjalan</option>
              <option value="not_started">Belum dimulai</option>
            </select>
          </div>
          <p aria-live="polite" className="sr-only">{shown.length} baris ditampilkan</p>
          {shown.length === 0 ? (
            <p className="p-6 text-sm text-slate-600">{rows.length === 0 ? 'Belum ada mahasiswa di kelas ini.' : 'Tidak ada yang cocok dengan pencarian atau filter.'}</p>
          ) : (
            <div className="overflow-auto rounded-b-2xl">
              <table className="w-full min-w-[800px] text-left text-xs">
                <caption className="sr-only">Mahasiswa pada latihan {scenario.title}</caption>
                <thead>
                  <tr className="bg-[#ede9fe] text-[#352f55]">
                    {HEADERS.map((h) => <th key={h} scope="col" className="px-3 h-9 font-bold">{h}</th>)}
                    <th scope="col" className="px-3 h-9"><span className="sr-only">Aksi</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shown.map((row) => <Row key={row.key} row={row} title={scenario.title} />)}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </>
    )
  }

  return (
    <DashboardLayout user={user} onLogout={onLogout}>
      <div className="flex flex-col gap-3 w-full -my-2">
        <BackLink to={`/dosen/kelas/${classId}`}>Daftar latihan</BackLink>
        {body()}
      </div>
    </DashboardLayout>
  )
}
