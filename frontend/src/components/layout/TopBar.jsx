import { Link } from 'react-router-dom'
import ThemeToggle from './ThemeToggle'
import TextSizeControl from './TextSizeControl'

/**
 * Bingkai bilah atas, dipakai navbar aplikasi dan header simulasi: logo dan tombol terang/gelap.
 * `homeTo` = tautan logo (kosong = bukan tautan, mis. saat simulasi berlangsung); `before`/`after` = isi di kiri-kanan logo, `children` = isi di kanan sesudah tombol tema.
 */
export default function TopBar({ before, after, children, className = '', homeTo }) {
  const Brand = homeTo ? Link : 'div'
  return (
    <header className={`ss-topbar h-14 z-50 flex items-center justify-between gap-2 sm:gap-3 px-2 sm:px-5 bg-brand rounded-b-2xl shadow-md ${className}`}>
      <div className="flex min-w-0 items-center gap-1 sm:gap-3">
        {before}
        <Brand {...(homeTo && { to: homeTo, 'aria-label': 'SafeSesi, ke beranda' })} className={`flex items-center gap-3 ${homeTo ? 'cursor-pointer' : ''}`}>
          <img src="/favicon.svg" alt="" height="36" className="h-9 w-auto shrink-0" />
          <span className="hidden sm:inline text-2xl leading-tight tracking-tight font-display font-bold">
            <span className="text-accent">Safe</span>
            <span className="text-white">Sesi</span>
          </span>
        </Brand>
        {after}
      </div>
      <div data-tour="topbar-kanan" className="flex shrink-0 items-center gap-1 sm:gap-3">
        <TextSizeControl />
        <ThemeToggle />
        {children}
      </div>
    </header>
  )
}
