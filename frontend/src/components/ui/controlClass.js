// Gaya bersama kotak isian dan dropdown. xs = di dalam kartu padat, sm = bilah filter, md = formulir dan dialog.
const BASE =
  'bg-slate-50 text-ink border border-slate-200 placeholder-slate-400 outline-none transition focus:bg-white focus:border-brand focus:ring-2 focus:ring-brand/40 disabled:opacity-50 disabled:cursor-not-allowed aria-[invalid=true]:border-rose-500'
const SIZES = {
  xs: 'h-8 px-3 text-xs rounded-full', // pemilih di dalam kartu padat (mis. header evaluasi)
  sm: 'h-9 px-3 text-xs rounded-full',
  md: 'h-10 px-4 text-sm rounded-full',
  area: 'px-3.5 py-2.5 text-sm rounded-2xl', // kotak isian banyak baris tidak dibulatkan penuh
}

export const controlClass = (size = 'sm', extra = '') => `${BASE} ${SIZES[size]} ${extra}`.trim()
