import { formatDateTime } from '../../utils/format'
import Button from '../ui/Button'
import PrivacyNote from './PrivacyNote'

/** Mode "buka lagi sesi ini". session = sesi bernomor yang masih berjalan, atau undefined. */
export default function ResumeSessionCard({ history, session, isClass, onResume, onOpenHistory }) {
  let content
  if (history.data === undefined) {
    content = history.error ? (
      <>
        <p role="alert" className="text-xs text-rose-700">Riwayat sesi belum bisa dimuat. {history.error.message}</p>
        <Button variant="outline" size="sm" icon="refresh" className="min-h-10" onClick={history.reload}>Coba lagi</Button>
      </>
    ) : (
      <p role="status" className="text-[11px] text-slate-600">Memeriksa sesi...</p>
    )
  } else if (!session) {
    content = (
      <>
        <p role="alert" className="text-xs text-slate-700">
          Sesi ini tidak bisa dibuka lagi: sudah selesai, atau bukan sesimu pada skenario ini.
        </p>
        <Button variant="outline" size="sm" icon="history" className="min-h-10" onClick={onOpenHistory}>Buka riwayat</Button>
      </>
    )
  } else {
    content = (
      <>
        <p className="text-xs text-slate-700">
          <b className="text-[#1e1a34]">Sesi {session.number}</b> · {formatDateTime(session.started_at)}. Percakapan
          dilanjutkan di sesi yang sama.
        </p>
        <PrivacyNote isClass={isClass} />
        <Button size="sm" iconRight="play_arrow" onClick={onResume} className="hidden lg:inline-flex w-full min-h-9">
          Buka lagi sesi
        </Button>
      </>
    )
  }

  return (
    <section aria-labelledby="buka-lagi" className="ss-fade-up bg-white rounded-xl p-4 shadow-xs border border-slate-100 flex flex-col gap-2.5">
      <h2 id="buka-lagi" className="text-sm font-bold text-[#1e1a34]">Buka lagi sesi ini</h2>
      {content}
    </section>
  )
}
