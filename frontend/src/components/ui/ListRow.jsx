/** Satu baris daftar: `leading` (ikon atau avatar), judul, `meta`, lalu lencana dan aksi di kanan. Berupa <li>. */
export default function ListRow({ leading, title, meta, delay = 0, children }) {
  return (
    <li
      style={{ animationDelay: `${delay}ms` }}
      className="ss-fade-up px-4 py-3 hover:bg-slate-50 transition-colors flex flex-col md:flex-row md:items-center justify-between gap-3"
    >
      <div className="flex items-center gap-3 min-w-0">
        {leading}
        <div className="flex flex-col min-w-0">
          <span className="text-xs md:text-sm font-bold text-[#1e1a34] truncate">{title}</span>
          <div className="flex items-center gap-1.5 text-slate-500 text-[11px] flex-wrap mt-0.5">{meta}</div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 shrink-0 justify-between md:justify-end">{children}</div>
    </li>
  )
}
