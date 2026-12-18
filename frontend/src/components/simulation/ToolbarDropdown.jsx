import CloseButton from '../ui/CloseButton'

// Tombol pil + kartu dropdown di atas panggung simulasi (Info Klien, Kamera, Transkrip).
// keepMounted: isi tetap terpasang saat ditutup (hanya disembunyikan), mis. agar kamera tidak dimatikan.
export default function ToolbarDropdown({ icon, label, title, open, onToggle, align = 'left', width = 'w-[280px]', indicator, headerAction, keepMounted = false, tour, tourContent, children }) {
  return (
    <div className="relative" data-tour={tour}>
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={open}
        className={`flex items-center gap-1.5 px-3.5 h-9 rounded-full shadow-xs border text-xs font-bold transition-all cursor-pointer ${
          open ? 'bg-brand-line text-brand border-brand-line' : 'bg-white text-brand border-slate-200 hover:bg-slate-50'
        }`}
      >
        <span className={`material-symbols-outlined text-[17px] ${open ? 'text-brand' : 'text-accent'}`}>{icon}</span>
        <span>{label}</span>
        {indicator}
        <span className={`material-symbols-outlined text-[16px] ${open ? 'text-brand' : 'text-slate-400'}`}>
          {open ? 'expand_less' : 'expand_more'}
        </span>
      </button>

      {(open || keepMounted) && (
        <div
          hidden={!open}
          data-tour={tourContent}
          className={`absolute top-11 ${align === 'right' ? 'right-0' : 'left-0'} ${width} max-w-[calc(100vw-2rem)] bg-white rounded-2xl p-3.5 shadow-lg border border-slate-200 z-40 text-ink ss-fade-up`}
        >
          <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-100">
            <div className="flex items-center gap-1.5">
              <span className="material-symbols-outlined text-accent text-base">{icon}</span>
              <span className="text-xs font-bold">{title || label}</span>
            </div>
            <div className="flex items-center gap-1">
              {headerAction}
              <CloseButton size="sm" label={`Tutup ${label}`} onClick={onToggle} />
            </div>
          </div>
          {children}
        </div>
      )}
    </div>
  )
}
