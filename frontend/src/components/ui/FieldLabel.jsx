/** Label isian dengan tanda Wajib / Opsional di kanan. Dipakai di dalam <label> atau <legend>. */
export default function FieldLabel({ label, required }) {
  return (
    <span className="flex flex-wrap items-baseline justify-between gap-x-2">
      <span className="text-xs font-bold text-ink">
        {label}
        {required && <span className="text-rose-600" aria-hidden="true"> *</span>}
      </span>
      <span className={`text-[10px] font-semibold uppercase tracking-wide ${required ? 'text-rose-700' : 'text-slate-500'}`}>
        {required ? 'Wajib' : 'Opsional'}
      </span>
    </span>
  )
}
