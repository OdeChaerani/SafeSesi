/** Catatan sebelum mulai: siapa yang bisa melihat sesi (harus sama dengan aturan akses backend, api/deps.py) dan saran ruangan. */
export default function PrivacyNote({ isClass }) {
  const icon = 'material-symbols-outlined text-[16px] text-[#352f55] shrink-0'
  return (
    <>
      <p className="flex items-center gap-1.5 text-[11px] text-slate-700">
        <span className={icon} aria-hidden="true">{isClass ? 'visibility' : 'lock'}</span>
        {isClass ? 'Terlihat olehmu dan dosen kelas ini. Dosen kelas dapat melihat pengamatan suara dan wajahmu.' : 'Hanya kamu yang bisa melihat sesi ini.'}
      </p>
      <p className="flex items-center gap-1.5 text-[11px] text-slate-700">
        <span className={icon} aria-hidden="true">mic</span>
        Gunakan ruangan yang tenang agar suara terekam dengan baik.
      </p>
    </>
  )
}
