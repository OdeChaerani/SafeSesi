/** Kepala bagian bernomor di tab Suara & wajah: penanda kecil, judul, dan keterangan di kanan. */
export default function SectionHeader({ number, kicker, title, chip, dot = '#f5b51b' }) {
  return (
    <header className="flex flex-wrap items-end justify-between gap-2 pt-2">
      <div>
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-white/70">
          <span className="h-2 w-2 rounded-full" style={{ background: dot }} aria-hidden="true" />
          Bagian {number} · {kicker}
        </p>
        <h2 className="text-lg font-bold text-white">{title}</h2>
      </div>
      {chip && <span className="rounded-full bg-[#ede9fe] px-2.5 py-1 text-[11px] font-semibold text-[#352f55]">{chip}</span>}
    </header>
  )
}
