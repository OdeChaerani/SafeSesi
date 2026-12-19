import { useState } from 'react'
import { sortByDue } from '../../utils/dueDate'
import DueSortSelect from '../../components/ui/DueSortSelect'
import { EmptyState, ErrorState } from '../../components/ui/SectionState'
import LecturerClassCard from '../../components/lecturer/LecturerClassCard'
import InfoCard from '../../components/ui/InfoCard'
import { useRequest } from '../../hooks/useRequest'
import { listLecturerClasses } from '../../services/lecturer'
import PageHeader from '../../components/ui/PageHeader'
import SearchInput from '../../components/ui/SearchInput'
import Button from '../../components/ui/Button'
import { CardGridSkeleton, InfoCardsSkeleton, SkeletonShell } from '../../components/ui/Skeleton'
export default function LecturerClassesPage() {
  const { data, error, reload } = useRequest(listLecturerClasses)
  const [order, setOrder] = useState('dekat')
  const [search, setSearch] = useState('')
  const needle = search.trim().toLowerCase()
  const shown = (data ?? []).filter((c) => !needle || `${c.name} ${c.academic_year}`.toLowerCase().includes(needle))
  const sum = (key) => (data ?? []).reduce((n, c) => n + c[key], 0)
  return (
    <div className="flex flex-col gap-3 w-full -my-2">
      <PageHeader title="Kelas">Kelas yang diampu beserta kemajuan latihannya.</PageHeader>
      {data === undefined ? (
        error ? (
          <ErrorState message={`Daftar kelas belum bisa dimuat. ${error.message}`} onRetry={reload} />
        ) : (
          <SkeletonShell label="Memuat kelas"><InfoCardsSkeleton /><CardGridSkeleton /></SkeletonShell>
        )
      ) : data.length === 0 ? (
        <div data-tour="dosen-kelas-kosong">
          <EmptyState icon="school" title="Belum ada kelas">Admin belum memasukkan akun ini ke kelas mana pun.</EmptyState>
        </div>
      ) : (
        <>
          <div data-tour="dosen-kelas-ringkasan" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
            <InfoCard icon="school" label="Kelas diampu">{data.length}</InfoCard>
            <InfoCard icon="assignment" tone="cream" label="Latihan ditugaskan">{sum('scenario_count')}</InfoCard>
            <InfoCard icon="task_alt" label="Pengerjaan selesai">{sum('completed_pairs')} <span className="text-xs font-semibold text-slate-500">/ {sum('total_pairs')}</span></InfoCard>
            <InfoCard icon="rate_review" tone="pink" label="Perlu tinjauan">{sum('pending_review_count')}</InfoCard>
          </div>
          {data.length > 1 && (
            <div role="search" className="flex flex-col sm:flex-row gap-2">
              <SearchInput className="flex-1" value={search} onChange={setSearch} placeholder="Cari nama kelas atau tahun akademik" label="Cari kelas" />
              <div data-tour="dosen-kelas-urut" className="flex sm:justify-end">
                <DueSortSelect value={order} onChange={setOrder} label="Urutkan kelas" />
              </div>
            </div>
          )}
          <p aria-live="polite" className="sr-only">{shown.length} kelas ditemukan</p>
          {shown.length === 0 ? (
            <EmptyState
              icon="search_off"
              title="Tidak ada kelas yang cocok"
              action={<Button className="min-h-10 mt-1" onClick={() => setSearch('')}>Hapus pencarian</Button>}
            >
              Coba kata kunci lain.
            </EmptyState>
          ) : (
            <ul data-tour="dosen-kelas-daftar" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
              {sortByDue(shown, order, 'next_due_at').map((c, i) => <LecturerClassCard key={c.id} klass={c} index={i} />)}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
