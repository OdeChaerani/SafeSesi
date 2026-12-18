import { SESSION_COLUMNS, SessionListSkeleton, SessionRow } from '../history/SessionRow'
import Button from '../ui/Button'
import { EmptyState, ErrorState } from '../ui/SectionState'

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
        action={<Button size="sm" className="min-h-9 mt-1" onClick={onStartFirst}>Mulai latihan pertama</Button>}
      >
        Sesi latihan akan tercatat di sini.
      </EmptyState>
    )
  } else {
    content = (
      <div className="bg-white border border-slate-200 rounded-2xl">
        {/* Judul kolom hanya hiasan visual; tiap baris sudah terbaca utuh oleh pembaca layar. */}
        <div aria-hidden="true" className={`hidden md:grid ${SESSION_COLUMNS} px-5 py-3 rounded-t-2xl border-b border-slate-200 bg-brand-soft text-xs font-semibold text-brand`}>
          <span>Latihan</span>
          <span>Waktu</span>
          <span>Jenis</span>
          <span>Status</span>
        </div>
        <ul className="flex flex-col gap-1 p-1">
          {data.items.map((item, index) => (
            <SessionRow key={item.id} item={item} onOpen={onOpen} delay={index * 40} />
          ))}
        </ul>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      {/* Section Header */}
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-lg md:text-xl text-ink font-bold font-display">Riwayat terbaru</h2>
          <p className="text-xs md:text-sm text-slate-600">Tiga sesi terakhir</p>
        </div>
        <button
          type="button"
          onClick={onSeeAll}
          className="min-h-8 text-xs text-slate-600 hover:text-brand flex items-center gap-1 font-medium rounded-lg cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-brand outline-none"
        >
          <span>Lihat semua</span>
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
        </button>
      </div>
      {content}
    </div>
  )
}
