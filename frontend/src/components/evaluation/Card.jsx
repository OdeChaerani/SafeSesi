/** Kartu dan keadaan kosong yang dipakai semua tab halaman hasil evaluasi. */
export default function Card({ title, subtitle, icon, action, children, className = '' }) {
  return (
    <section className={`ss-fade-up bg-white p-4 rounded-xl shadow-xs border border-slate-100 flex flex-col gap-3 ${className}`}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className="w-8 h-8 shrink-0 rounded-lg bg-[#ede9fe] text-[#352f55] flex items-center justify-center">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">{icon}</span>
            </span>
            <div>
              <h2 className="text-sm font-bold text-[#1e1a34]">{title}</h2>
              {subtitle && <p className="text-[11px] text-slate-600">{subtitle}</p>}
            </div>
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  )
}

export function EmptyNote({ icon, title, children }) {
  return (
    <div className="flex flex-col items-center text-center gap-2 py-8">
      <div className="w-11 h-11 rounded-xl bg-[#ede9fe] text-[#352f55] flex items-center justify-center">
        <span className="material-symbols-outlined text-[24px]">{icon}</span>
      </div>
      <h3 className="text-sm font-bold text-[#1e1a34]">{title}</h3>
      <p className="text-xs text-[#64748b] max-w-sm">{children}</p>
    </div>
  )
}
