/** Kartu ringkas berikon: label di atas, isi di bawah. */
export default function InfoCard({ icon, label, children }) {
  return (
    <div className="bg-white rounded-xl border border-slate-100 shadow-xs px-4 py-3 flex items-center gap-3">
      <span className="w-10 h-10 rounded-xl bg-[#ede9fe] text-[#352f55] flex items-center justify-center shrink-0">
        <span className="material-symbols-outlined text-[22px]" aria-hidden="true">{icon}</span>
      </span>
      <div className="min-w-0">
        <p className="text-[11px] text-slate-600">{label}</p>
        <p className="text-sm font-bold text-[#1e1a34]">{children}</p>
      </div>
    </div>
  )
}
