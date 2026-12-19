/** items: [{ id, label, icon? }]. `stretch` membagi lebar rata. Isi tab dirender oleh pemanggil. */
export default function Tabs({ items, value, onChange, label, stretch = false, className = '' }) {
  return (
    <div role="tablist" aria-label={label} className={`flex gap-0.5 overflow-x-auto p-1 ${className}`}>
      {items.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          data-tour={t.tour}
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={`${stretch ? 'flex-1' : ''} min-w-max min-h-9 inline-flex items-center justify-center gap-1.5 px-4 text-xs rounded-full cursor-pointer transition-colors outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-brand ${
            value === t.id ? 'bg-brand text-white font-bold' : 'text-slate-600 font-semibold hover:bg-slate-100 hover:text-ink'
          }`}
        >
          {t.icon && <span className="material-symbols-outlined !text-[16px]" aria-hidden="true">{t.icon}</span>}
          {t.label}
        </button>
      ))}
    </div>
  )
}
