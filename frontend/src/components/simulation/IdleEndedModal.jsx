import Button from '../ui/Button'
import Modal from '../ui/Modal'

/** Dialog saat server menutup sesi karena tidak ada aktivitas. Tidak bisa ditutup: pengguna memilih salah satu tombol. */
export default function IdleEndedModal({ minutes, hasTurns, onEvaluation, onContinue, onBack }) {
  return (
    <Modal labelledBy="idle-title" dismissable={false} className="w-[min(26rem,calc(100vw-2rem))]">
      <h2 id="idle-title" className="bg-brand-line px-5 py-4 text-base font-bold font-display text-ink">Sesi berakhir otomatis</h2>
      <div className="flex flex-col gap-4 p-5">
        <p className="text-sm text-slate-700">
          Tidak ada aktivitas selama {minutes} menit, jadi sesi ditutup. Pesan terakhir yang kamu kirim <b>tidak terkirim</b>.{' '}
          {hasTurns ? 'Percakapan sampai giliran terakhir tetap tersimpan.' : 'Belum ada percakapan yang tersimpan, jadi sesi ini tidak bisa dievaluasi.'}
        </p>
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={onBack} className="min-h-10">Kembali</Button>
          {hasTurns && <Button variant="outline" icon="play_circle" onClick={onContinue} className="min-h-10">Sesi lanjutan</Button>}
          {hasTurns && <Button icon="analytics" onClick={onEvaluation} className="min-h-10">Lihat evaluasi</Button>}
        </div>
      </div>
    </Modal>
  )
}
