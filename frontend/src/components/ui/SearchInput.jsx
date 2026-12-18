import Spinner from './Spinner'

/**
 * Kolom cari berbentuk pil. `label` dibacakan pembaca layar; `className` mengatur lebar pembungkusnya.
 * Tombol hapus isian sudah disediakan browser untuk type="search".
 */
export default function SearchInput({ value, onChange, label, pending = false, className = '', ...props }) {
  return (
    <div className={`relative ${className}`}>
      <span className="material-symbols-outlined absolute left-4 top-1/2 -translate-y-1/2 !text-[20px] text-accent pointer-events-none" aria-hidden="true">search</span>
      <input
        type="search"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={100}
        aria-label={label}
        className="w-full h-11 pl-11 pr-10 text-sm text-ink bg-white border border-slate-200 rounded-full placeholder-slate-500 outline-none transition focus:border-brand focus:ring-2 focus:ring-brand/40"
        {...props}
      />
      {pending && <Spinner className="absolute right-4 top-3.5 text-brand" />}
    </div>
  )
}
