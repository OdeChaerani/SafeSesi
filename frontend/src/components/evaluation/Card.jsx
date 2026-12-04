import Panel from '../ui/Panel'

/** Kartu dan keadaan kosong yang dipakai semua tab halaman hasil evaluasi. */
export default function Card({ title, subtitle, icon, action, children, className = '', tone = 'bg-brand-line' }) {
  return (
    <Panel as="section" round="2xl" className={`ss-fade-up p-5 flex flex-col gap-4 ${className}`}>
      {title && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2.5">
            <span className={`w-10 h-10 shrink-0 rounded-full text-ink flex items-center justify-center ${tone}`}>
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">{icon}</span>
            </span>
            <div>
              <h2 className="text-base font-bold font-display text-ink">{title}</h2>
              {subtitle && <p className="text-[11px] text-slate-600">{subtitle}</p>}
            </div>
          </div>
          {action}
        </div>
      )}
      {children}
    </Panel>
  )
}

export function EmptyNote({ icon, title, children }) {
  return (
    <div className="flex flex-col items-center text-center gap-2 py-8">
      <div className="w-12 h-12 rounded-full bg-brand-line text-ink flex items-center justify-center">
        <span className="material-symbols-outlined text-[24px]">{icon}</span>
      </div>
      <h3 className="text-sm font-bold text-ink">{title}</h3>
      <p className="text-xs text-slate-500 max-w-sm">{children}</p>
    </div>
  )
}
