import { Link } from 'react-router-dom'

export default function BackLink({ to, onClick, children }) {
  return (
    <Link to={to} onClick={onClick} className="inline-flex items-center gap-1 w-fit min-h-8 rounded-lg text-xs font-semibold text-[#e6deff] hover:text-white outline-none focus-visible:ring-2 focus-visible:ring-white">
      <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
      {children}
    </Link>
  )
}
