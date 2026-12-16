import ThemeToggle from './ThemeToggle'

/**
 * Bingkai bilah atas, dipakai navbar aplikasi dan header simulasi: logo dan tombol terang/gelap.
 * `before`/`after` = isi di kiri-kanan logo, `children` = isi di kanan sesudah tombol tema.
 */
export default function TopBar({ before, after, children, className = '' }) {
  return (
    <header className={`ss-topbar h-14 z-50 flex items-center justify-between gap-3 px-5 bg-brand rounded-b-2xl shadow-md ${className}`}>
      <div className="flex min-w-0 items-center gap-3">
        {before}
        <img src="/favicon.svg" alt="" height="36" className="h-9 w-auto shrink-0" />
        <span className="text-2xl leading-tight tracking-tight font-display font-bold">
          <span className="text-accent">Safe</span>
          <span className="text-white">Sesi</span>
        </span>
        {after}
      </div>
      <div data-tour="topbar-kanan" className="flex items-center gap-3">
        <ThemeToggle />
        {children}
      </div>
    </header>
  )
}
