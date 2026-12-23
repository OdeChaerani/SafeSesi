import { controlClass } from './controlClass'

const stepClass = 'select-none flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-brand-faint text-brand cursor-pointer hover:bg-brand-soft disabled:opacity-40 disabled:cursor-default outline-none focus-visible:ring-2 focus-visible:ring-brand'

/**
 * Isian angka bulat dengan tombol − dan +, bisa juga diketik. value/onChange memakai teks (kosong = belum diisi).
 * allowEmpty: kosong adalah nilai sah (mis. "ikut kelas"); menekan − di nilai terkecil mengosongkannya.
 */
export default function NumberStepper({ value, onChange, min, max, allowEmpty = false, className = '', ...props }) {
  const n = value === '' ? null : Number(value)
  const set = (next) => onChange(next === null ? '' : String(Math.min(max, Math.max(min, next))))
  const down = () => (n === null ? set(min) : n <= min && allowEmpty ? set(null) : set(n - 1))
  const up = () => set(n === null ? min : n + 1)
  return (
    <div role="group" className={`flex items-center gap-2 ${className}`}>
      <button type="button" aria-label="Kurangi" disabled={n === null || (n <= min && !allowEmpty)} onClick={down} className={stepClass}>
        <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">remove</span>
      </button>
      <input
        type="text"
        inputMode="numeric"
        maxLength={2}
        value={value}
        onChange={(e) => onChange(e.target.value.replace(/\D/g, ''))}
        onFocus={(e) => e.target.select()}
        onBlur={() => value !== '' && set(Number(value))}
        className={controlClass('md', 'min-w-0 flex-1 text-center font-semibold tabular-nums')}
        {...props}
      />
      <button type="button" aria-label="Tambah" disabled={n !== null && n >= max} onClick={up} className={stepClass}>
        <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">add</span>
      </button>
    </div>
  )
}
