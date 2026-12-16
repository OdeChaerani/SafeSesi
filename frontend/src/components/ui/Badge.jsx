/** Tag/label pil untuk seluruh aplikasi. size 'md' untuk keterangan berupa kalimat. */
export default function Badge({
  children,
  variant = 'neutral',
  icon,
  size = 'sm',
  className = '',
}) {
  const baseStyles =
    `inline-flex items-center font-semibold rounded-full ${size === 'md' ? 'gap-1.5 text-xs px-3.5 py-1.5' : 'gap-1 text-[11px] px-2.5 py-0.5'}`

  const variants = {
    unattempted: 'bg-slate-100 text-slate-600',
    attempted: 'bg-brand text-white',
    neutral: 'bg-slate-100 text-slate-600',
    primary: 'bg-brand text-white',
    success: 'bg-emerald-50 text-emerald-700 border border-emerald-200/60',
    warning: 'bg-amber-50 text-amber-800 border border-amber-200/60',
    danger: 'bg-rose-50 text-rose-700 border border-rose-200/60',
  }

  return (
    <span
      className={`${baseStyles} ${variants[variant] || variants.neutral} ${className}`}
    >
      {icon && (
        <span className={`material-symbols-outlined shrink-0 ${size === 'md' ? '!text-[16px]' : 'text-[13px]'}`} aria-hidden="true">{icon}</span>
      )}
      {children}
    </span>
  )
}

