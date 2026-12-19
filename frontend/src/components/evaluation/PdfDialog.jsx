import CloseButton from '../ui/CloseButton'
import Modal from '../ui/Modal'

const OPTIONS = [
  { kind: 'short', icon: 'description', title: '1 halaman', note: 'Skor global, hitungan perilaku MITI, dan penilaian dosen.' },
  { kind: 'full', icon: 'library_books', title: 'Lengkap', note: 'Semua skor, ditambah umpan balik, detail MITI, proses MI, dan transkrip.' },
]

/** Pilihan isi PDF sebelum dialog cetak browser dibuka. */
export default function PdfDialog({ onClose, onChoose }) {
  return (
    <Modal labelledBy="pdf-dialog-title" onClose={onClose} closeOnBackdrop className="w-[min(26rem,calc(100vw-2rem))]">
      <div className="flex items-center justify-between gap-3 bg-brand-line py-2 pl-5 pr-3">
        <h2 id="pdf-dialog-title" className="text-base font-bold font-display text-ink">Unduh PDF</h2>
        <CloseButton label="Batal" onClick={onClose} />
      </div>
      <div className="flex flex-col gap-2 p-5">
        {OPTIONS.map((option) => (
          <button
            key={option.kind}
            type="button"
            onClick={() => onChoose(option.kind)}
            className="flex items-start gap-3 rounded-xl border border-slate-200 p-3 text-left cursor-pointer hover:bg-brand-soft focus-visible:ring-2 focus-visible:ring-brand outline-none"
          >
            <span className="material-symbols-outlined text-brand !text-[24px]" aria-hidden="true">{option.icon}</span>
            <span className="flex flex-col gap-0.5">
              <span className="text-sm font-bold text-ink">{option.title}</span>
              <span className="text-xs leading-relaxed text-slate-600">{option.note}</span>
            </span>
          </button>
        ))}
      </div>
    </Modal>
  )
}
