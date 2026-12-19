import Button from './Button'

/**
 * Keadaan galat di tengah area, dengan tombol coba lagi. Tanpa kotak: warnanya mengikuti latar halaman.
 * `plain`: di dalam kartu yang sudah berbingkai (warna teks kartu). `compact`: lebih rapat, untuk bagian halaman atau kartu kecil.
 * `children`: tombol tambahan, sebaris dengan tombol coba lagi.
 */
export function ErrorState({ message, onRetry, plain = false, compact = false, children }) {
  return (
    <div role="alert" className={`ss-fade-in flex flex-col items-center justify-center gap-3 text-center ${compact ? 'py-6' : 'py-16'}`}>
      <span className="w-12 h-12 rounded-2xl bg-rose-50 text-rose-600 flex items-center justify-center">
        <span className="material-symbols-outlined text-[26px]" aria-hidden="true">error</span>
      </span>
      <p className={`text-sm max-w-md ${plain ? 'text-rose-700' : 'text-onpage'}`}>{message}</p>
      <div className="flex flex-wrap items-center justify-center gap-2">
        <Button variant="outline" size="sm" icon="refresh" onClick={onRetry} className="min-h-10">
          Coba lagi
        </Button>
        {children}
      </div>
    </div>
  )
}

/**
 * Keadaan kosong yang jujur, di tengah area dan tanpa kotak, dengan satu aksi lanjutan opsional.
 * `plain`: di dalam kartu yang sudah punya bingkai (warna teks kartu, lebih rapat). `large`: lebih lega, untuk isi halaman.
 * `titleAs`: tingkat judul bila perlu masuk daftar heading ('h2', 'h3'); bawaannya paragraf.
 */
export function EmptyState({ icon, title, children, action, plain = false, large = false, titleAs: Title = 'p' }) {
  const frame = plain ? (large ? 'px-6 py-14' : 'py-8') : 'py-16'
  return (
    <div className={`ss-fade-in flex flex-col items-center text-center gap-2 ${frame}`}>
      <span className={`${large ? 'w-14 h-14' : 'w-12 h-12'} rounded-2xl bg-brand-soft text-brand flex items-center justify-center`}>
        <span className={`material-symbols-outlined ${large ? 'text-[30px]' : 'text-[26px]'}`} aria-hidden="true">{icon}</span>
      </span>
      <Title className={`${large ? 'text-base' : 'text-sm'} font-bold ${plain ? 'text-ink' : 'text-onpage'}`}>{title}</Title>
      {children && <p className={`${large ? 'text-sm' : 'text-xs'} max-w-md ${plain ? 'text-slate-600' : 'text-onpage-muted'}`}>{children}</p>}
      {action}
    </div>
  )
}
