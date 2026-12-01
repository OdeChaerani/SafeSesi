/** Siapa yang bisa melihat sesi. Harus sama dengan aturan akses backend (api/deps.py). */
export default function PrivacyNote({ isClass }) {
  return (
    <p className="flex items-center gap-1.5 text-[11px] text-slate-700">
      <span className="material-symbols-outlined text-[16px] text-[#352f55] shrink-0" aria-hidden="true">
        {isClass ? 'visibility' : 'lock'}
      </span>
      {isClass ? 'Terlihat olehmu dan dosen kelas ini.' : 'Hanya kamu yang bisa melihat sesi ini.'}
    </p>
  )
}
