/** Catatan sebelum mulai: siapa yang bisa melihat sesi (harus sama dengan aturan akses backend, api/deps.py) dan saran ruangan. */
export default function PrivacyNote({ isClass, idleMinutes }) {
  const rows = [
    [isClass ? 'visibility' : 'lock', 'bg-pink-soft', isClass ? 'Sesi ini terlihat oleh mahasiswa yang berlatih dan dosen kelas ini, termasuk pengamatan suara dan wajah.' : 'Sesi ini bersifat privat.'],
    ['mic', 'bg-cream', 'Gunakan ruangan yang tenang agar suara terekam dengan baik.'],
    idleMinutes && ['timer', 'bg-brand-line', `Sesi berakhir otomatis bila tidak ada aktivitas selama ${idleMinutes} menit. Percakapan yang sudah tersimpan tetap bisa dievaluasi.`],
  ].filter(Boolean)
  return <NoteList rows={rows} />
}

/** rows: [ikon, warna latar, teks]. */
function NoteList({ rows }) {
  return (
    <ul className="flex flex-col gap-2">
      {rows.map(([icon, tone, text]) => (
        <li key={icon} className="flex items-center gap-2.5 text-[11px] leading-snug text-slate-700">
          <span className={`w-8 h-8 shrink-0 rounded-full text-ink flex items-center justify-center ${tone}`}>
            <span className="material-symbols-outlined !text-[16px]" aria-hidden="true">{icon}</span>
          </span>
          {text}
        </li>
      ))}
    </ul>
  )
}
