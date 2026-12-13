import { controlClass } from '../ui/controlClass'

/** Satu isian teks di panel akun: label, kotak, bantuan, peringatan, dan galat. onChange menerima nilainya. */
export default function PanelField({ id, label, value, onChange, help, warning, error, inputRef, ...inputProps }) {
  return (
    <div className="group">
      <label htmlFor={id} className="block text-xs font-semibold text-ink mb-1.5 transition-colors group-focus-within:text-primary">
        {label}
      </label>
      <input
        ref={inputRef}
        id={id}
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        aria-invalid={Boolean(error)}
        aria-describedby={`${id}-info`}
        className={controlClass('md', `w-full ${error ? 'ss-shake' : ''}`)}
        {...inputProps}
      />
      <div id={`${id}-info`} className="mt-1 space-y-0.5 text-[11px]">
        {help && <p className="text-slate-600">{help}</p>}
        {warning && <p className="ss-fade-in text-amber-800">{warning}</p>}
        {error && (
          <p role="alert" className="ss-fade-in text-rose-700 font-semibold">
            {error}
          </p>
        )}
      </div>
    </div>
  )
}
