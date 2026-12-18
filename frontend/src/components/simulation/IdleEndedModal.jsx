import Button from '../ui/Button'
import CloseButton from '../ui/CloseButton'
import Modal from '../ui/Modal'

/** Dialog saat server menutup sesi karena tidak ada aktivitas. Tidak bisa ditutup dengan Esc atau klik latar: pengguna memilih tombol aksi atau ✕ (keluar dari ruang simulasi, sesi tetap tersimpan). */
export default function IdleEndedModal({ minutes, hasTurns, onEvaluation, onContinue, onBack }) {
  return (
    <Modal labelledBy="idle-title" dismissable={false} className="w-[min(26rem,calc(100vw-2rem))]">
      <div className="flex items-center justify-between gap-3 bg-brand-line py-2 pl-5 pr-3">
        <h2 id="idle-title" className="text-base font-bold font-display text-ink">Sesi berakhir otomatis</h2>
        <CloseButton label="Kembali" onClick={onBack} />
      </div>
      <div className="flex flex-col gap-4 p-5">
        <p className="text-sm text-slate-700">
          Tidak ada aktivitas selama {minutes} menit, jadi sesi ditutup. Pesan terakhir <b>tidak terkirim</b>.{' '}
          {hasTurns ? 'Percakapan sampai giliran terakhir tetap tersimpan.' : 'Belum ada percakapan yang tersimpan, jadi sesi ini tidak bisa dievaluasi.'}
        </p>
        {hasTurns && (
          <div className="flex flex-col gap-2">
            <Button icon="analytics" onClick={onEvaluation} className="w-full min-h-11">Lihat evaluasi</Button>
            <Button variant="outline" icon="play_circle" onClick={onContinue} className="w-full min-h-11">Sesi lanjutan</Button>
          </div>
        )}
      </div>
    </Modal>
  )
}
