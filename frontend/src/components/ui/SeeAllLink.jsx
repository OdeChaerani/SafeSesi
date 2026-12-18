import { Link } from 'react-router-dom'

/** Tautan "Lihat semua" di ujung kanan judul bagian. `label` menjelaskan tujuannya bagi pembaca layar. */
export default function SeeAllLink({ to, label, children = 'Lihat semua' }) {
  return (
    <Link
      to={to}
      aria-label={label}
      className="min-h-8 text-xs text-slate-600 hover:text-brand inline-flex items-center gap-1 font-medium rounded-lg transition-colors focus-visible:ring-2 focus-visible:ring-brand outline-none"
    >
      <span>{children}</span>
      <span className="material-symbols-outlined text-[16px]" aria-hidden="true">arrow_forward</span>
    </Link>
  )
}
