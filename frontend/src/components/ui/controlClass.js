// Gaya bersama kotak isian dan dropdown. sm = bilah filter, md = formulir dan dialog.
const BASE =
  'bg-slate-50 text-ink rounded-xl border border-slate-300 placeholder-slate-500 outline-none transition focus:bg-white focus:border-brand focus:ring-2 focus:ring-brand/40 disabled:opacity-50 disabled:cursor-not-allowed aria-[invalid=true]:border-rose-500'
const SIZES = { sm: 'h-9 px-3 text-xs', md: 'h-10 px-3.5 text-sm' }

export const controlClass = (size = 'sm', extra = '') => `${BASE} ${SIZES[size]} ${extra}`.trim()
