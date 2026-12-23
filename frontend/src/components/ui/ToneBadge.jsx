// Satu status satu warna: ungu = menunggu dinilai, biru = sedang dievaluasi, hijau = sudah dievaluasi, merah = bermasalah, abu = kosong.
const BADGES = {
  green: 'bg-emerald-100 text-emerald-900 border-transparent',
  sky: 'bg-sky-100 text-sky-900 border-transparent',
  purple: 'bg-purple-100 text-purple-900 border-transparent',
  red: 'bg-red-100 text-red-800 border-transparent',
  slate: 'bg-slate-100 text-slate-700 border-transparent',
  amber: 'bg-amber-100 text-amber-900 border-transparent',
  // Jenis latihan memakai warna identitas aplikasi: ungu merek untuk Mandiri, krem (aksen) untuk Kelas.
  solo: 'bg-brand-soft text-brand border-transparent',
  class: 'bg-cream text-ink border-transparent',
}

/** Tag status/jenis selembut warna. equal: lebar seragam dan rata tengah, untuk kolom di tabel. */
export default function ToneBadge({ tone, label, equal = false }) {
  return (
    <span className={`border text-[11px] font-semibold px-2 py-0.5 rounded-full flex items-center ${equal ? 'w-36 justify-center md:justify-self-center' : 'w-fit'} ${BADGES[tone]}`}>
      <span className="truncate" title={label}>{label}</span>
    </span>
  )
}
