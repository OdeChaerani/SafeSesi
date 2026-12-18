import { useState } from 'react'
import ClassCard from '../../components/classes/ClassCard'
import { EmptyState, ErrorState } from '../../components/ui/SectionState'
import Button from '../../components/ui/Button'
import InfoCard from '../../components/ui/InfoCard'
import { useRequest } from '../../hooks/useRequest'
import { getClasses } from '../../services/classes'
import { formatDateTime } from '../../utils/format'
import { sortByDue } from '../../utils/dueDate'
import DueSortSelect from '../../components/ui/DueSortSelect'
import SearchInput from '../../components/ui/SearchInput'
import Select from '../../components/ui/Select'
import PageHeader from '../../components/ui/PageHeader'
import { Bone, CardGridSkeleton, InfoCardsSkeleton, SkeletonShell } from '../../components/ui/Skeleton'

// Daftar kelas yang diikuti mahasiswa; isi kelas (latihan) ada di halaman detail.
export default function StudentClassesPage() {
  const { data, error, reload } = useRequest(getClasses)
  const [search, setSearch] = useState('')
  const [year, setYear] = useState('') // '' = semua tahun akademik
  const [sort, setSort] = useState('dekat') // 'dekat', 'jauh', 'tahun' (terbaru dulu), 'nama'

  const years = [...new Set((data ?? []).map((c) => c.academic_year))].sort().reverse()
  const needle = search.trim().toLowerCase()
  const matched = (data ?? [])
    .filter(
      (c) =>
        (!year || c.academic_year === year) &&
        (!needle || `${c.name} ${c.academic_year} ${c.lecturers.join(' ')}`.toLowerCase().includes(needle)),
    )
    .sort((a, b) =>
      sort === 'nama'
        ? a.name.localeCompare(b.name, 'id')
        : b.academic_year.localeCompare(a.academic_year) || a.name.localeCompare(b.name, 'id'),
    )
  const shown = sortByDue(matched, sort, 'next_due_at')
  const hasFilters = Boolean(search || year)
  const nextDue = (data ?? []).filter((c) => c.next_due_at).sort((a, b) => a.next_due_at.localeCompare(b.next_due_at))[0]
  const totalScenarios = (data ?? []).reduce((n, c) => n + c.scenario_count, 0)
  const totalDone = (data ?? []).reduce((n, c) => n + Math.min(c.completed_count, c.scenario_count), 0)

  return (
    <div className="flex flex-col gap-3 w-full -my-2">
      <PageHeader title="Kelas">Kelas yang diikuti beserta latihan yang ditetapkan dosen.</PageHeader>

      {data === undefined ? (
        error ? (
          <ErrorState message={`Daftar kelas belum bisa dimuat. ${error.message}`} onRetry={reload} />
        ) : (
          <SkeletonShell label="Memuat kelas">
            <InfoCardsSkeleton count={3} cols="sm:grid-cols-3" />
            <div className="grid grid-cols-1 md:grid-cols-3 gap-2 md:gap-3" aria-hidden="true">
              <Bone className="h-11 rounded-full md:col-span-2" />
              <div className="grid grid-cols-2 gap-2">
                <Bone className="h-11 rounded-full" />
                <Bone className="h-11 rounded-full" />
              </div>
            </div>
            <CardGridSkeleton />
          </SkeletonShell>
        )
      ) : data.length === 0 ? (
        <EmptyState icon="school" title="Belum terdaftar di kelas">
          Kelas muncul di sini setelah admin memasukkan akun ini ke sebuah kelas. Latihan tetap bisa dilakukan lewat latihan mandiri.
        </EmptyState>
      ) : (
        <>
          <div data-tour="kelas-ringkasan" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <InfoCard icon="school" label="Kelas aktif">{data.length}</InfoCard>
            <InfoCard icon="task_alt" tone="cream" label="Latihan selesai">
              {totalDone} <span className="text-xs font-semibold text-slate-500">/ {totalScenarios}</span>
            </InfoCard>
            <InfoCard icon="event" tone="pink" label="Tenggat terdekat">
              {nextDue ? (
                <>
                  {formatDateTime(nextDue.next_due_at)}
                  <span className="block text-[11px] font-semibold text-slate-500">{nextDue.name}</span>
                </>
              ) : (
                <span className="text-sm font-semibold text-slate-500">Tidak ada tenggat</span>
              )}
            </InfoCard>
          </div>

          {/* Tiga kolom dan jarak yang sama dengan kartu ringkasan di atas: cari = kolom 1-2, dua dropdown = kolom 3. */}
          <div data-tour="kelas-filter" role="search" className="grid grid-cols-1 md:grid-cols-3 gap-2 md:gap-3">
            <SearchInput className="md:col-span-2" value={search} onChange={setSearch} placeholder="Cari nama kelas, dosen, atau tahun akademik" label="Cari kelas" />
            <div className="grid grid-cols-2 gap-2">
              <Select className="!h-11 !rounded-full w-full" value={year} onChange={(e) => setYear(e.target.value)} aria-label="Filter menurut tahun akademik">
                <option value="">Semua tahun akademik</option>
                {years.map((y) => <option key={y} value={y}>{y}</option>)}
              </Select>
              <DueSortSelect className="w-full" value={sort} onChange={setSort} label="Urutkan kelas">
                <option value="tahun">Urutkan: tahun terbaru</option>
                <option value="nama">Urutkan: nama kelas</option>
              </DueSortSelect>
            </div>
          </div>
          <p aria-live="polite" className="sr-only">{shown.length} kelas ditemukan</p>

          {shown.length === 0 ? (
            <EmptyState
              icon="search_off"
              title="Tidak ada kelas yang cocok"
              action={hasFilters && <Button className="min-h-10 mt-1" onClick={() => { setSearch(''); setYear('') }}>Hapus pencarian dan filter</Button>}
            >
              Coba kata kunci lain atau ubah filter tahun akademik.
            </EmptyState>
          ) : (
            <ul data-tour="kelas-daftar" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
              {shown.map((klass, index) => (
                <ClassCard key={klass.id} klass={klass} index={index} />
              ))}
            </ul>
          )}
        </>
      )}
    </div>
  )
}
