import { Link } from 'react-router-dom'
import useBack, { hasPreviousPage } from '../../hooks/useBack'

/** Tautan "Kembali". `to` hanya dipakai bila tidak ada halaman sebelumnya. `onClick` boleh membatalkan dengan preventDefault. */
export default function BackLink({ to, onClick, 'data-tour': tour }) {
  const back = useBack(to)
  const handleClick = (e) => {
    onClick?.(e)
    // Klik dengan tombol pengubah (buka di tab baru) dibiarkan ke browser.
    if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.shiftKey || !hasPreviousPage()) return
    e.preventDefault()
    back()
  }
  return (
    <Link to={to} onClick={handleClick} data-tour={tour} className="inline-flex items-center gap-1 w-fit min-h-8 rounded-lg text-xs font-semibold text-onpage-muted hover:text-onpage outline-none focus-visible:ring-2 focus-visible:ring-onpage">
      <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">arrow_back</span>
      Kembali
    </Link>
  )
}
