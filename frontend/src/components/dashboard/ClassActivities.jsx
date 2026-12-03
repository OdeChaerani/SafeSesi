import { useCallback, useMemo } from 'react'
import { Link } from 'react-router-dom'
import { useRequest } from '../../hooks/useRequest'
import { getClassScenarios } from '../../services/classes'
import { pendingByDue } from '../../utils/dueDate'
import ScenarioCard from '../catalog/ScenarioCard'
import ClassCard from '../classes/ClassCard'
import { EmptyState, ErrorState } from './SectionState'

const gridClass = 'grid grid-cols-1 md:grid-cols-2 gap-4'

function CardSkeleton() {
  return (
    <div role="status" className="h-48 bg-white p-4 md:p-5 rounded-xl border border-slate-100 space-y-3">
      <span className="sr-only">Memuat kegiatan kelas</span>
      <span className="ss-skeleton block h-4 w-24 rounded-full" />
      <span className="ss-skeleton block h-4 w-3/4 rounded" />
      <span className="ss-skeleton block h-12 rounded-lg" />
    </div>
  )
}

/**
 * Latihan yang belum dikerjakan dari semua kelas, diurutkan menurut tenggat. Kelas dimuat paralel,
 * sehingga kegagalan satu kelas tidak menghilangkan latihan kelas lain.
 */
function PendingExercises({ classes, onOpenBriefing }) {
  const load = useCallback(async () => {
    const results = await Promise.allSettled(classes.map((klass) => getClassScenarios(klass.id)))
    return {
      items: pendingByDue(results.flatMap((r, i) => (r.value?.items ?? []).map((item) => ({ ...item, classId: classes[i].id })))),
      failed: classes.filter((_, i) => results[i].status === 'rejected').map((klass) => klass.name),
    }
  }, [classes])
  const { data, isLoading, reload } = useRequest(load)

  if (data === undefined) {
    return (
      <div className={gridClass}>
        <CardSkeleton />
        <CardSkeleton />
      </div>
    )
  }

  return (
    <>
      {data.failed.length > 0 && !isLoading && (
        <ErrorState message={`Kegiatan ${data.failed.join(', ')} belum bisa dimuat.`} onRetry={reload} />
      )}
      <ul className={gridClass}>
        {data.items.map((item, index) => (
          <ScenarioCard key={`${item.classId}-${item.id}`} scenario={item} index={index} onStart={() => onOpenBriefing(item, item.classId)} />
        ))}
      </ul>
    </>
  )
}

/** classes = hasil useRequest(getClasses). */
export default function ClassActivities({ classes, onOpenBriefing }) {
  const { data: allClasses, error, reload } = classes
  // Beranda hanya menampilkan kelas yang masih punya latihan belum selesai; semua kelas ada di halaman Kelas.
  // useMemo: daftar ini menjadi dependensi pemuatan latihan, jadi referensinya harus stabil.
  const data = useMemo(() => allClasses?.filter((c) => c.scenario_count > 0 && c.completed_count < c.scenario_count), [allClasses])
  return (
    <div className="flex flex-col gap-3">
      {/* Section Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-accent inline-block" />
          <h2 className="text-base md:text-lg text-white font-bold tracking-tight">Kegiatan kelas</h2>
        </div>
        <div className="flex items-center gap-2">
          {data?.length > 0 && (
            <span className="text-[11px] text-brand-on-muted font-medium bg-white/10 px-2.5 py-0.5 rounded-full">
              {data.length} kelas belum selesai
            </span>
          )}
          {allClasses?.length > 0 && (
            <Link to="/kelas-saya" className="text-[11px] font-semibold text-brand-on hover:text-white underline-offset-2 hover:underline">
              Semua kelas
            </Link>
          )}
        </div>
      </div>

      {data === undefined ? (
        error ? (
          <ErrorState message={`Daftar kelas belum bisa dimuat. ${error.message}`} onRetry={reload} />
        ) : (
          <div className={gridClass}>
            <CardSkeleton />
            <CardSkeleton />
          </div>
        )
      ) : allClasses.length === 0 ? (
        <EmptyState icon="school" title="Kamu belum terdaftar di kelas">
          Kegiatan kelas muncul di sini setelah akunmu dihubungkan ke sebuah kelas.
        </EmptyState>
      ) : data.length === 0 ? (
        <>
          <p className="flex items-center gap-1.5 text-xs text-brand-on-muted">
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">task_alt</span>
            Tidak ada latihan kelas yang perlu dikerjakan. Ringkasan kelasmu:
          </p>
          <ul className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 gap-4">
            {allClasses.map((klass, index) => (
              <ClassCard key={klass.id} klass={klass} index={index} />
            ))}
          </ul>
        </>
      ) : (
        <PendingExercises classes={data} onOpenBriefing={onOpenBriefing} />
      )}
    </div>
  )
}
