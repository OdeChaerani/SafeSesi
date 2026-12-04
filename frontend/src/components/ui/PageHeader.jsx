/** Judul halaman, langsung di atas latar halaman. `eyebrow` = label kecil di atas judul, `children` = keterangan, `action` = tombol di kanan. */
export default function PageHeader({ title, eyebrow, children, action }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0 text-onpage">
        {eyebrow && <span className="inline-block bg-brand-soft text-brand text-[11px] px-2 py-0.5 mb-1 rounded-full font-semibold">{eyebrow}</span>}
        <h1 className="text-xl font-bold font-display break-words">{title}</h1>
        {children && <p className="text-xs text-onpage-muted">{children}</p>}
      </div>
      {action}
    </header>
  )
}
