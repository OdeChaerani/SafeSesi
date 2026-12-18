import Button from '../ui/Button'
import Card from './Card'
import { EmptyState } from '../ui/SectionState'
import { SHORT_SESSION_S } from '../../utils/evaluationShared'
import Panel from '../ui/Panel'

// Isi yang dijanjikan harus sama dengan aturan durasi evaluator (sesi 5 menit atau kurang: kode perilaku saja).
const RESULTS = [
  { icon: 'label', title: 'Kode perilaku', info: 'Jenis tiap ucapan konselor' },
  { icon: 'insights', title: 'Skor global', info: 'Empat skor, skala 1–5', long: true },
  { icon: 'lightbulb', title: 'Umpan balik', info: 'Kekuatan dan contoh respons', long: true },
  { icon: 'route', title: 'Proses MI', info: 'Yang terlihat di percakapan', long: true },
]

export function ReadyPanel({ seconds, onRun, busy }) {
  const short = seconds != null && seconds <= SHORT_SESSION_S
  return (
    <Panel as="section" round="2xl" className="ss-fade-up p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold font-display text-ink">Sesi ini belum dinilai</h2>
          <p className="text-xs text-slate-600">Penilaian memakai MITI dan hanya sebagai bahan latihan.</p>
        </div>
        <Button icon="play_arrow" loading={busy} onClick={onRun} className="min-h-10">
          {busy ? 'Memulai...' : 'Jalankan evaluasi'}
        </Button>
      </div>
      <ul className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {RESULTS.map(({ icon, title, info, long }, index) => {
          const off = short && long
          const tone = ['bg-brand-soft', 'bg-cream', 'bg-pink-soft', 'bg-emerald-100'][index]
          return (
            <li
              key={title}
              style={{ animationDelay: `${index * 70}ms` }}
              className={`ss-fade-up rounded-2xl p-4 flex flex-col gap-2 border ${off ? 'border-dashed border-slate-300' : `ss-lift border-transparent ${tone}`}`}
            >
              <span className={`w-9 h-9 rounded-full flex items-center justify-center ${off ? 'bg-slate-100 text-slate-500' : 'bg-white text-brand'}`}>
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">{icon}</span>
              </span>
              <span className="text-xs font-bold text-ink">{title}</span>
              <span className="text-[11px] text-slate-600">{off ? 'Tidak untuk sesi 5 menit atau kurang' : info}</span>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}

// --- Keadaan sebelum hasil tersedia --------------------------------------------------------

export function StatusPanel({ evaluation, onRun, busy }) {
  if (evaluation.status === 'running') {
    return (
      <Card>
        <div className="flex flex-col items-center text-center gap-2 py-8" role="status">
          <span className="material-symbols-outlined animate-spin text-[32px] text-brand">progress_activity</span>
          <h3 className="text-sm font-bold text-ink">Sedang dinilai</h3>
          <p className="text-xs text-slate-500">Biasanya butuh 1–2 menit. Halaman ini akan diperbarui sendiri.</p>
        </div>
      </Card>
    )
  }
  return (
    <Card>
      <div role="alert">
        <EmptyState plain titleAs="h3" icon="error" title="Penilaian gagal">{evaluation.error_message || 'Terjadi kendala saat menilai.'}</EmptyState>
      </div>
      <div className="flex justify-center -mt-4 pb-4">
        <Button icon={busy ? 'hourglass_top' : 'refresh'} onClick={onRun} disabled={busy}>{busy ? 'Memulai...' : 'Coba lagi'}</Button>
      </div>
    </Card>
  )
}

// --- Tab Ringkasan (b, c, d) ---------------------------------------------------------------
