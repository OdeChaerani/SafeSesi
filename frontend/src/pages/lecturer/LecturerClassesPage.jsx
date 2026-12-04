import { EmptyState, ErrorState, LoadingText } from '../../components/dashboard/SectionState'
import LecturerClassCard from '../../components/lecturer/LecturerClassCard'
import InfoCard from '../../components/ui/InfoCard'
import { useRequest } from '../../hooks/useRequest'
import { listLecturerClasses } from '../../services/lecturer'
import PageHeader from '../../components/ui/PageHeader'

export default function LecturerClassesPage() {
  const { data, error, reload } = useRequest(listLecturerClasses)
  const sum = (key) => (data ?? []).reduce((n, c) => n + c[key], 0)
  return (
    <div className="flex flex-col gap-3 w-full -my-2">
      <PageHeader title="Kelas" />
      {data === undefined ? (
        error ? (
          <ErrorState message={`Daftar kelas belum bisa dimuat. ${error.message}`} onRetry={reload} />
        ) : (
          <LoadingText>Memuat kelas...</LoadingText>
        )
      ) : data.length === 0 ? (
        <EmptyState icon="school" title="Belum ada kelas">Admin belum memasukkanmu ke kelas mana pun.</EmptyState>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <InfoCard icon="school" label="Kelas diampu">{data.length}</InfoCard>
            <InfoCard icon="assignment" label="Latihan ditugaskan">{sum('scenario_count')}</InfoCard>
            <InfoCard icon="task_alt" label="Pengerjaan selesai">{sum('completed_pairs')} <span className="text-xs font-semibold text-slate-500">/ {sum('total_pairs')}</span></InfoCard>
            <InfoCard icon="rate_review" label="Perlu tinjauan">{sum('pending_review_count')}</InfoCard>
          </div>
          <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {data.map((c, i) => <LecturerClassCard key={c.id} klass={c} index={i} />)}
          </ul>
        </>
      )}
    </div>
  )
}
