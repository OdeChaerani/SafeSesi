import { useCallback } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import ScenarioCard from '../components/catalog/ScenarioCard'
import { EmptyState, ErrorState } from '../components/dashboard/SectionState'
import BackLink from '../components/ui/BackLink'
import InfoCard from '../components/ui/InfoCard'
import { useRequest } from '../hooks/useRequest'
import { getClassScenarios } from '../services/classes'
import { formatRemaining, nearestDue } from '../utils/dueDate'
import { formatDateTime } from '../utils/format'

// Isi satu kelas: latihan yang ditetapkan dosen beserta status dan hasilnya.
export default function StudentClassDetailPage() {
  const { classId } = useParams()
  const navigate = useNavigate()
  const load = useCallback(() => getClassScenarios(classId), [classId])
  const { data, error, reload } = useRequest(load)

  const back = <BackLink to="/kelas-saya">Semua kelas</BackLink>

  if (data === undefined) {
    return (
      <div className="flex flex-col gap-3 w-full -my-2">
        {back}
        {error ? (
          error.status === 403 || error.status === 404 ? (
            <EmptyState icon="school" title="Kelas tidak ditemukan">
              Kelas ini tidak ada, sudah nonaktif, atau kamu bukan anggotanya.
            </EmptyState>
          ) : (
            <ErrorState message={`Kelas belum bisa dimuat. ${error.message}`} onRetry={reload} />
          )
        ) : (
          <p role="status" className="text-sm text-[#e6deff]">Memuat kelas...</p>
        )}
      </div>
    )
  }

  const { class_info: klass, items } = data
  const done = items.filter((i) => i.completed_attempts > 0).length
  const next = nearestDue(items)
  const attempts = items.reduce((n, i) => n + i.total_attempts, 0)

  return (
    <div className="flex flex-col gap-3 w-full -my-2">
      {back}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="text-white">
          <span className="inline-block bg-[#ede9fe] text-[#352f55] text-[11px] px-2 py-0.5 rounded-full font-semibold">{klass.academic_year}</span>
          <h1 className="text-xl font-bold font-display mt-1">{klass.name}</h1>
          <p className="text-xs text-[#e6deff]">
            Dosen: {klass.lecturers.join(', ') || 'belum ditetapkan'} · {klass.student_count} mahasiswa terdaftar
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <InfoCard icon="task_alt" label="Kemajuan">{done} dari {items.length} selesai</InfoCard>
        <InfoCard icon="event" label="Tenggat terdekat">
          {next ? (
            <>
              {formatDateTime(next.due_at)}
              <span className="block text-[11px] font-semibold text-slate-500">{next.title} · {formatRemaining(next.due_at)}</span>
            </>
          ) : (
            <span className="text-sm font-semibold text-slate-500">Tidak ada tenggat</span>
          )}
        </InfoCard>
        <InfoCard icon="replay" label="Total percobaan">{attempts} kali</InfoCard>
      </div>

      <h2 className="text-base md:text-lg text-white font-bold tracking-tight mt-1">Daftar latihan</h2>
      {items.length === 0 ? (
        <EmptyState icon="assignment" title="Belum ada latihan">Dosen belum menetapkan latihan untuk kelas ini.</EmptyState>
      ) : (
        <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {items.map((item, index) => (
            <ScenarioCard
              key={item.id}
              scenario={item}
              index={index}
              klass={klass}
              onStart={() => navigate(`/latihan-mandiri/${item.id}/briefing?kelas=${klass.id}`)}
            />
          ))}
        </ul>
      )}
    </div>
  )
}
