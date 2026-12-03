import { useState } from 'react'
import ClassCard from '../components/classes/ClassCard'
import { EmptyState, ErrorState } from '../components/dashboard/SectionState'
import Button from '../components/ui/Button'
import { useRequest } from '../hooks/useRequest'
import { getClasses } from '../services/classes'
import { formatDateTime } from '../utils/format'

const controlClass =
  'h-9 px-3 bg-white text-[#1e1a34] text-xs rounded-xl border border-slate-300 outline-none transition focus:border-[#352f55] focus:ring-2 focus:ring-[#352f55]/40'

function StatCard({ icon, label, children }) {
  return (
    <div className="bg-white rounded-xl border border-slate-100 shadow-xs p-4 flex items-center gap-3">
      <span className="w-10 h-10 rounded-xl bg-[#ede9fe] text-[#352f55] flex items-center justify-center shrink-0">
        <span className="material-symbols-outlined text-[22px]" aria-hidden="true">{icon}</span>
      </span>
      <div className="min-w-0">
        <p className="text-[11px] text-slate-600">{label}</p>
        <p className="text-base font-bold text-[#1e1a34]">{children}</p>
      </div>
    </div>
  )
}

function CardSkeleton() {
  return (
    <div role="status" className="bg-white rounded-xl border border-slate-100 overflow-hidden">
      <span className="sr-only">Memuat kelas</span>
      <span className="ss-skeleton block h-28" />
      <div className="p-4 space-y-2">
        <span className="ss-skeleton block h-3 w-1/3 rounded" />
        <span className="ss-skeleton block h-4 w-3/4 rounded" />
      </div>
    </div>
  )
}

// Daftar kelas yang diikuti mahasiswa; isi kelas (latihan) ada di halaman detail.
export default function StudentClassesPage() {
  const { data, error, reload } = useRequest(getClasses)
  const [search, setSearch] = useState('')
  const [year, setYear] = useState('') // '' = semua tahun akademik
  const [sort, setSort] = useState('tahun') // 'tahun' (terbaru dulu) atau 'nama'

  const years = [...new Set((data ?? []).map((c) => c.academic_year))].sort().reverse()
  const needle = search.trim().toLowerCase()
  const shown = (data ?? [])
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
  const hasFilters = Boolean(search || year)
  const nextDue = (data ?? []).filter((c) => c.next_due_at).sort((a, b) => a.next_due_at.localeCompare(b.next_due_at))[0]
  const totalScenarios = (data ?? []).reduce((n, c) => n + c.scenario_count, 0)
  const totalDone = (data ?? []).reduce((n, c) => n + Math.min(c.completed_count, c.scenario_count), 0)

  return (
    <div className="flex flex-col gap-3 w-full -my-2">
      <div className="text-white">
        <h1 className="text-xl font-bold font-display">Kelas saya</h1>
        <p className="text-xs text-[#e6deff]">Kelas praktikum yang kamu ikuti beserta latihan yang ditetapkan dosen.</p>
      </div>

      {data === undefined ? (
        error ? (
          <ErrorState message={`Daftar kelas belum bisa dimuat. ${error.message}`} onRetry={reload} />
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            <CardSkeleton />
            <CardSkeleton />
            <CardSkeleton />
          </div>
        )
      ) : data.length === 0 ? (
        <EmptyState icon="school" title="Kamu belum terdaftar di kelas">
          Kelas muncul di sini setelah admin memasukkanmu ke sebuah kelas. Kamu tetap bisa berlatih lewat latihan mandiri.
        </EmptyState>
      ) : (
        <>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <StatCard icon="school" label="Kelas aktif">{data.length}</StatCard>
            <StatCard icon="task_alt" label="Latihan selesai">
              {totalDone} <span className="text-xs font-semibold text-slate-500">/ {totalScenarios}</span>
            </StatCard>
            <StatCard icon="event" label="Tenggat terdekat">
              {nextDue ? (
                <>
                  {formatDateTime(nextDue.next_due_at)}
                  <span className="block text-[11px] font-semibold text-slate-500">{nextDue.name}</span>
                </>
              ) : (
                <span className="text-sm font-semibold text-slate-500">Tidak ada tenggat</span>
              )}
            </StatCard>
          </div>

          <div role="search" className="flex flex-col md:flex-row gap-2">
            <div className="relative flex-1">
              <span className="material-symbols-outlined absolute left-3 top-2 text-[20px] text-slate-500" aria-hidden="true">search</span>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                maxLength={100}
                placeholder="Cari nama kelas, dosen, atau tahun akademik"
                aria-label="Cari kelas"
                className={`${controlClass} w-full !pl-10`}
              />
            </div>
            <select value={year} onChange={(e) => setYear(e.target.value)} aria-label="Filter menurut tahun akademik" className={controlClass}>
              <option value="">Semua tahun akademik</option>
              {years.map((y) => <option key={y} value={y}>{y}</option>)}
            </select>
            <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Urutkan kelas" className={controlClass}>
              <option value="tahun">Urutkan: tahun terbaru</option>
              <option value="nama">Urutkan: nama kelas</option>
            </select>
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
            <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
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
