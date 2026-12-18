const SIZES = { sm: ['h-7 w-7', 'text-[18px]'], md: ['h-10 w-10', 'text-[20px]'] }
const TONES = { slate: 'text-slate-500 hover:bg-slate-100 hover:text-ink', amber: 'text-slate-700 hover:bg-amber-100' }

/** Tombol ×. label dibacakan pembaca layar; className hanya untuk posisi. */
export default function CloseButton({ label = 'Tutup', size = 'md', tone = 'slate', className = '', ...props }) {
  const [box, icon] = SIZES[size]
  return (
    <button
      type="button"
      aria-label={label}
      className={`${box} ${TONES[tone]} shrink-0 rounded-full flex items-center justify-center cursor-pointer transition disabled:cursor-default disabled:opacity-40 disabled:hover:bg-transparent outline-none focus-visible:ring-2 focus-visible:ring-brand ${className}`}
      {...props}
    >
      <span className={`material-symbols-outlined !${icon}`} aria-hidden="true">close</span>
    </button>
  )
}
