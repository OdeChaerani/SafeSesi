import Button from './Button'

/** Keadaan galat di dalam kartu, dengan tombol coba lagi. */
export function ErrorState({ message, onRetry }) {
  return (
    <div role="alert" className="flex flex-wrap items-center justify-between gap-3 p-4 bg-white rounded-2xl border border-rose-200">
      <p className="text-xs text-rose-700">{message}</p>
      <Button variant="outline" size="sm" icon="refresh" onClick={onRetry} className="min-h-10">
        Coba lagi
      </Button>
    </div>
  )
}

/**
 * Keadaan kosong yang jujur, dengan satu aksi lanjutan opsional.
 * `plain`: tanpa kotak, untuk di dalam kartu yang sudah punya bingkai. `large`: lebih lega, untuk isi halaman.
 * `titleAs`: tingkat judul bila perlu masuk daftar heading ('h2', 'h3'); bawaannya paragraf.
 */
export function EmptyState({ icon, title, children, action, plain = false, large = false, titleAs: Title = 'p' }) {
  const frame = plain ? (large ? 'px-6 py-14' : 'py-8') : 'p-8 bg-white rounded-2xl border border-slate-200'
  return (
    <div className={`ss-fade-in flex flex-col items-center text-center gap-2 ${frame}`}>
      <span className={`${large ? 'w-14 h-14' : 'w-12 h-12'} rounded-2xl bg-brand-soft text-brand flex items-center justify-center`}>
        <span className={`material-symbols-outlined ${large ? 'text-[30px]' : 'text-[26px]'}`} aria-hidden="true">{icon}</span>
      </span>
      <Title className={`${large ? 'text-base' : 'text-sm'} font-bold text-ink`}>{title}</Title>
      {children && <p className={`${large ? 'text-sm' : 'text-xs'} text-slate-600 max-w-md`}>{children}</p>}
      {action}
    </div>
  )
}

/** Teks pemuatan di atas latar halaman. */
export function LoadingText({ children }) {
  return <p role="status" className="text-sm text-onpage-muted">{children}</p>
}
