import Input from './Input'

/**
 * Kolom cari berikon. `label` dibacakan pembaca layar; `className` mengatur lebar pembungkusnya.
 * Tombol hapus isian sudah disediakan browser untuk type="search".
 */
export default function SearchInput({ value, onChange, label, size = 'sm', pending = false, className = '', inputClassName = '', ...props }) {
  return (
    <div className={`relative ${className}`}>
      <span className="material-symbols-outlined absolute left-3 top-1/2 -translate-y-1/2 !text-[18px] text-slate-500 pointer-events-none" aria-hidden="true">search</span>
      <Input
        type="search"
        size={size}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        maxLength={100}
        aria-label={label}
        className={`w-full !pl-10 !pr-10 ${inputClassName}`}
        {...props}
      />
      {pending && <span className="ss-spinner absolute right-3 top-2.5 text-brand" aria-hidden="true" />}
    </div>
  )
}
