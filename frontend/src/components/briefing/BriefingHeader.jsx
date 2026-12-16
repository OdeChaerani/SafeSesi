/** Breadcrumb halaman briefing. className = nama kelas (kosong untuk latihan mandiri). */
export default function BriefingHeader({ title, className, onBack }) {
  return (
    <header className="flex flex-col gap-0.5">
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-[11px] text-onpage-muted font-medium flex-wrap">
        <button
          type="button"
          onClick={onBack}
          className="min-h-8 flex items-center gap-1 rounded-lg hover:text-onpage transition-colors cursor-pointer focus-visible:ring-2 focus-visible:ring-onpage outline-none"
        >
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_back</span>
          <span>Kembali</span>
        </button>
        {className && (
          <>
            <span aria-hidden="true" className="opacity-50">/</span>
            <span className="break-words">{className}</span>
          </>
        )}
        <span aria-hidden="true" className="opacity-50">/</span>
        <span aria-current="page" className="text-onpage font-semibold">Briefing pra-sesi</span>
      </nav>
      <h1 className="mt-1 text-2xl md:text-3xl font-bold font-display text-onpage break-words">{title}</h1>
      <p className="text-sm text-onpage-muted">Kenali klien dan konteksnya sebelum sesi dimulai.</p>
    </header>
  )
}
