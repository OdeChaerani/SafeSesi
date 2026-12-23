import { useCallback, useState } from 'react'
import { useParams } from 'react-router-dom'
import { ReviewLink } from '../../components/lecturer/ReviewList'
import ScoreCell from '../../components/lecturer/ScoreCell'
import BackLink from '../../components/ui/BackLink'
import Badge from '../../components/ui/Badge'
import HeroBand from '../../components/ui/HeroBand'
import Panel from '../../components/ui/Panel'
import Select from '../../components/ui/Select'
import { EmptyState, ErrorState } from '../../components/ui/SectionState'
import { HeroSkeleton, SkeletonShell, TableSkeleton } from '../../components/ui/Skeleton'
import ToneBadge from '../../components/ui/ToneBadge'
import UserAvatar from '../../components/ui/UserAvatar'
import { useRequest } from '../../hooks/useRequest'
import { getClassRecap, listReviewSessions } from '../../services/lecturer'
import { formatDateTime, formatScore } from '../../utils/format'
import { PROGRESS_LABELS } from '../../utils/lecturer'

const COLUMNS = 'md:grid-cols-[minmax(0,3fr)_minmax(0,1.3fr)_minmax(0,1fr)_minmax(0,1.3fr)_minmax(0,1.6fr)_8rem] md:gap-3'

// Satu mahasiswa di satu kelas: nilai tiap latihan dan jalan pintas ke sesi terakhirnya untuk ditinjau.
export default function LecturerStudentPage() {
  const { classId, studentId } = useParams()
  const [detail, setDetail] = useState(false)
  const load = useCallback(
    () =>
      Promise.all([getClassRecap(classId), listReviewSessions(new URLSearchParams({ class_id: classId, student_id: studentId, per_page: 100 }))]).then(
        ([recap, sessions]) => ({ recap, sessions: sessions.items }),
      ),
    [classId, studentId],
  )
  const { data, error, reload } = useRequest(load)

  const body = () => {
    if (data === undefined) {
      if (!error) return <SkeletonShell label="Memuat mahasiswa"><HeroSkeleton /><TableSkeleton columns="minmax(0,3fr) minmax(0,1.3fr) minmax(0,1fr) minmax(0,1.3fr) minmax(0,1.6fr) 8rem" cells={['lines', 'tag', 'value', 'lines', 'value', 'button']} rows={3} /></SkeletonShell>
      if (error.status === 403 || error.status === 404) {
        return <EmptyState icon="school" title="Kelas tidak ditemukan">Kelas ini tidak ada, sudah nonaktif, atau bukan kelas yang diampu.</EmptyState>
      }
      return <ErrorState message={`Nilai mahasiswa belum bisa dimuat. ${error.message}`} onRetry={reload} />
    }
    const { recap, sessions } = data
    const student = recap.students.find((s) => String(s.user_id) === studentId)
    if (!student) return <EmptyState icon="person_off" title="Mahasiswa tidak ditemukan">Mahasiswa ini tidak ada di kelas ini.</EmptyState>
    // Daftar sesi terbaru dulu, jadi yang pertama per latihan adalah sesi terakhir.
    const latest = new Map()
    for (const item of sessions) if (!latest.has(item.scenario_id)) latest.set(item.scenario_id, item)
    const showDetail = detail && recap.reviewers.length > 1
    return (
      <>
        <Panel as="header" round="2xl" data-tour="dosen-mahasiswa-header" className="ss-fade-up overflow-hidden">
          <HeroBand
            media={<UserAvatar user={{ id: student.user_id, name: student.name, photo_v: student.photo_v }} className="w-20 h-20 text-lg ring-4 ring-white shadow-sm" />}
            action={<Badge variant="neutral" size="md" icon="grade">{student.average != null ? `Rata-rata ${formatScore(student.average)}` : 'Belum ada nilai'}</Badge>}
          >
            <h1 className="text-xl md:text-2xl font-bold font-display text-ink break-words">{student.name}</h1>
            <p className="text-xs text-slate-700">{student.npm || '-'} · Kelas {recap.class_name}</p>
          </HeroBand>
        </Panel>

        {recap.reviewers.length > 1 && (
          <div className="flex">
            <Select className="!h-11 !rounded-full" value={detail ? 'detail' : 'rata'} onChange={(e) => setDetail(e.target.value === 'detail')} aria-label="Tampilan nilai">
              <option value="rata">Rata-rata saja</option>
              <option value="detail">Rata-rata + nilai tiap dosen</option>
            </Select>
          </div>
        )}

        <Panel round="2xl" data-tour="dosen-mahasiswa-latihan">
          {/* Judul kolom hanya hiasan visual; tiap baris sudah terbaca utuh oleh pembaca layar. */}
          <div aria-hidden="true" className={`hidden md:grid ${COLUMNS} px-5 py-3 rounded-t-2xl border-b border-slate-200 bg-brand-soft text-xs font-semibold text-brand text-center`}>
            <span className="text-left">Latihan</span>
            <span>Status</span>
            <span>Jumlah sesi</span>
            <span>Terakhir</span>
            <span>Nilai</span>
            <span>Aksi</span>
          </div>
          {recap.scenarios.length === 0 ? (
            <p className="p-6 text-sm text-slate-600">Belum ada latihan di kelas ini.</p>
          ) : (
            <ul className="flex flex-col gap-1 p-1">
              {recap.scenarios.map((sc, index) => {
                const cell = student.cells.find((c) => c.scenario_id === sc.id)
                const progress = PROGRESS_LABELS[cell.status]
                const last = latest.get(sc.id)
                return (
                  <li
                    key={sc.id}
                    style={{ animationDelay: `${index * 40}ms` }}
                    className={`ss-fade-up flex flex-col items-start gap-2 md:grid md:items-center ${COLUMNS} rounded-2xl px-4 py-3 transition duration-200 hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_8px_20px_-8px_rgba(30,26,52,0.25)]`}
                  >
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold text-brand">Latihan {index + 1}</p>
                      <p className="text-sm font-bold text-ink break-words">{sc.title}</p>
                    </div>
                    <ToneBadge equal tone={progress.tone} label={progress.text} />
                    <p className="text-xs text-ink md:text-center">{cell.session_count > 0 ? `${cell.session_count} sesi` : '-'}</p>
                    <p className="text-xs text-ink md:text-center">
                      {last?.ended_at ? formatDateTime(last.ended_at).split(', ').map((part) => <span key={part} className="block">{part}</span>) : '-'}
                    </p>
                    <div className="md:flex md:justify-center">
                      <ScoreCell cell={cell} detail={showDetail} reviewers={recap.reviewers} />
                    </div>
                    <div className="md:flex md:justify-center">
                      {last ? <ReviewLink sessionId={last.id} label={`${student.name}, ${sc.title}`} /> : <span className="text-xs text-slate-600">-</span>}
                    </div>
                  </li>
                )
              })}
            </ul>
          )}
        </Panel>
      </>
    )
  }

  return (
    <div className="flex flex-col gap-3 w-full -my-2">
      <BackLink to={`/dosen/kelas/${classId}?tab=mahasiswa`} />
      {body()}
    </div>
  )
}
