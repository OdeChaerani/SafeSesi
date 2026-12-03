import { EmptyState, ErrorState } from '../components/dashboard/SectionState'
import DashboardLayout from '../components/layout/DashboardLayout'
import LecturerClassCard from '../components/lecturer/LecturerClassCard'
import { useRequest } from '../hooks/useRequest'
import { listLecturerClasses } from '../services/lecturer'

export default function LecturerClassesPage({ user, onLogout }) {
  const { data, error, reload } = useRequest(listLecturerClasses)
  return (
    <DashboardLayout user={user} onLogout={onLogout}>
      <div className="flex flex-col gap-3 w-full -my-2">
        <h1 className="text-xl font-bold font-display text-white">Kelas</h1>
        {data === undefined ? (
          error ? (
            <ErrorState message={`Daftar kelas belum bisa dimuat. ${error.message}`} onRetry={reload} />
          ) : (
            <p role="status" className="text-sm text-[#e6deff]">Memuat kelas...</p>
          )
        ) : data.length === 0 ? (
          <EmptyState icon="school" title="Belum ada kelas">Admin belum memasukkanmu ke kelas mana pun.</EmptyState>
        ) : (
          <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
            {data.map((c, i) => <LecturerClassCard key={c.id} klass={c} index={i} />)}
          </ul>
        )}
      </div>
    </DashboardLayout>
  )
}
