import { SessionListSkeleton, SessionRow } from '../history/SessionRow'
import { EmptyState, ErrorState } from './SectionState'

/** sessions = hasil useRequest daftar sesi. */
export default function RecentHistory({ sessions, onStartFirst, onOpen, onSeeAll }) {
  const { data, error, reload } = sessions

  let content
  if (data === undefined) {
    content = error ? (
      <ErrorState message={`Riwayat belum bisa dimuat. ${error.message}`} onRetry={reload} />
    ) : (
      <SessionListSkeleton />
    )
  } else if (data.items.length === 0) {
    content = (
      <EmptyState
        icon="history"
        title="Belum ada sesi"
        action={
          <button
            type="button"
            onClick={onStartFirst}
            className="mt-1 bg-[#f5b51b] hover:bg-[#e2a613] text-[#1e1a34] px-3 py-2 rounded-lg text-xs font-bold cursor-pointer transition active:scale-95"
          >
            Mulai latihan pertamamu
          </button>
        }
      >
        Sesi latihanmu akan tercatat di sini.
      </EmptyState>
    )
  } else {
    content = (
      <ul className="bg-white rounded-xl shadow-xs border border-slate-100 overflow-hidden divide-y divide-slate-100">
        {data.items.map((item, index) => (
          <SessionRow key={item.id} item={item} onOpen={onOpen} delay={index * 40} />
        ))}
      </ul>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Section Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-full bg-[#ede9fe] inline-block" />
          <h2 className="text-base md:text-lg text-white font-bold tracking-tight">Riwayat terbaru</h2>
        </div>
        <button
          type="button"
          onClick={onSeeAll}
          className="min-h-8 text-xs text-[#d3daea] hover:text-white flex items-center gap-1 font-medium rounded-lg cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-white outline-none"
        >
          <span>Lihat semua</span>
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
        </button>
      </div>
      {content}
    </div>
  )
}
