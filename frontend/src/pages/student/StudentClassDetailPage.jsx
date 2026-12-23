import { useCallback, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import ScenarioCard from '../../components/catalog/ScenarioCard'
import { EmptyState, ErrorState } from '../../components/ui/SectionState'
import BackLink from '../../components/ui/BackLink'
import InfoCard from '../../components/ui/InfoCard'
import { useRequest } from '../../hooks/useRequest'
import { getClassScenarios } from '../../services/classes'
import { formatRemaining, nearestDue, sortByDue } from '../../utils/dueDate'
import DueSortSelect from '../../components/ui/DueSortSelect'
import SearchInput from '../../components/ui/SearchInput'
import { formatDateTime } from '../../utils/format'
import Badge from '../../components/ui/Badge'
import HeroBand from '../../components/ui/HeroBand'
import Panel from '../../components/ui/Panel'
import { Bone, CardGridSkeleton, HeroSkeleton, InfoCardsSkeleton, SkeletonShell } from '../../components/ui/Skeleton'
// Isi satu kelas: latihan yang ditetapkan dosen beserta status dan hasilnya.
export default function StudentClassDetailPage() {
  const { classId } = useParams()
  const navigate = useNavigate()
  const load = useCallback(() => getClassScenarios(classId), [classId])
  const { data, error, reload } = useRequest(load)

  const [order, setOrder] = useState('dekat')
  const [search, setSearch] = useState('')

  const back = <BackLink to="/kelas-saya" />

  if (data === undefined) {
    return (
      <div className="flex flex-col gap-3 w-full -my-2">
        {back}
        {error ? (
          error.status === 403 || error.status === 404 ? (
            <EmptyState icon="school" title="Kelas tidak ditemukan">
              Kelas ini tidak ada, sudah nonaktif, atau akun ini bukan anggotanya.
            </EmptyState>
          ) : (
            <ErrorState message={`Kelas belum bisa dimuat. ${error.message}`} onRetry={reload} />
          )
        ) : (
          <SkeletonShell label="Memuat kelas"><HeroSkeleton /><InfoCardsSkeleton count={3} cols="sm:grid-cols-3" /><Bone className="h-6 w-40 rounded" /><CardGridSkeleton tall /></SkeletonShell>
        )}
      </div>
    )
  }

  const { class_info: klass, items } = data
  const query = search.trim().toLowerCase()
  const shown = query ? items.filter((item) => `${item.title} ${item.client_name}`.toLowerCase().includes(query)) : items
  const done = items.filter((i) => i.completed_attempts > 0).length
  const next = nearestDue(items)
  const attempts = items.reduce((n, i) => n + i.total_attempts, 0)

  return (
    <div className="flex flex-col gap-3 w-full -my-2">
      {back}
      <Panel as="header" round="2xl" data-tour="detail-kelas-header" className="ss-fade-up overflow-hidden">
        <HeroBand
          media={
            <span className="w-16 h-16 shrink-0 rounded-full bg-white text-brand flex items-center justify-center">
              <span className="material-symbols-outlined !text-[32px]" aria-hidden="true">school</span>
            </span>
          }
          action={<Badge variant="neutral" size="md" icon="calendar_month">{klass.academic_year}</Badge>}
        >
          <h1 className="text-xl md:text-2xl font-bold font-display text-ink break-words">{klass.name}</h1>
          <p className="text-xs text-slate-700">
            Dosen: {klass.lecturers.join(', ') || 'belum ditetapkan'}
          </p>
        </HeroBand>
      </Panel>

      <div data-tour="detail-kelas-ringkasan" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <InfoCard icon="task_alt" label="Kemajuan">{done} dari {items.length} selesai</InfoCard>
        <InfoCard icon="event" tone="pink" label="Tenggat terdekat">
          {next ? (
            <>
              {formatDateTime(next.due_at)}
              <span className="block text-[11px] font-semibold text-slate-500">{next.title} · {formatRemaining(next.due_at)}</span>
            </>
          ) : (
            <span className="text-sm font-semibold text-slate-500">Tidak ada tenggat</span>
          )}
        </InfoCard>
        <InfoCard icon="replay" tone="cream" label="Total percobaan">{attempts} kali</InfoCard>
      </div>

      <div className="flex flex-wrap items-center gap-2 mt-1">
        <h2 className="text-base md:text-lg text-onpage font-bold font-display">Daftar latihan</h2>
        {items.length > 1 && (
          <div data-tour="detail-kelas-cari" className="ml-auto flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:items-center">
            <SearchInput className="sm:w-72" value={search} onChange={setSearch} placeholder="Cari judul atau nama klien" label="Cari latihan" />
            <DueSortSelect value={order} onChange={setOrder} label="Urutkan latihan" />
          </div>
        )}
      </div>
      {items.length === 0 ? (
        <EmptyState icon="assignment" title="Belum ada latihan">Dosen belum menetapkan latihan untuk kelas ini.</EmptyState>
      ) : shown.length === 0 ? (
        <EmptyState icon="search_off" title="Tidak ada latihan yang cocok">Coba kata kunci lain.</EmptyState>
      ) : (
        <ul data-tour="detail-kelas-daftar" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {sortByDue(shown, order).map((item, index) => (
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
