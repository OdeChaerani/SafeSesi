import { formatDateTime } from '../../utils/format'
import Button from '../ui/Button'
import PrivacyNote from './PrivacyNote'
import Panel from '../ui/Panel'

/** Mode "buka lagi sesi ini". session = sesi bernomor yang masih berjalan, atau undefined. */
export default function ResumeSessionCard({ history, session, isClass, idleMinutes, onResume, onOpenHistory }) {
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
          Sesi ini tidak bisa dibuka lagi: sudah selesai, atau bukan sesi pada skenario ini.
        </p>
        <Button variant="outline" size="sm" icon="history" className="min-h-10" onClick={onOpenHistory}>Buka riwayat</Button>
      </>
    )
  } else {
    content = (
      <>
        <p className="text-xs text-slate-700">
          <b className="text-ink">Sesi {session.number}</b> · {formatDateTime(session.started_at)}. Percakapan
          dilanjutkan di sesi yang sama.
        </p>
        <PrivacyNote isClass={isClass} idleMinutes={idleMinutes} />
        <Button size="sm" iconRight="play_arrow" onClick={onResume} className="hidden lg:inline-flex w-full min-h-11">
          Buka lagi sesi
        </Button>
      </>
    )
  }

  return (
    <Panel as="section" round="2xl" aria-labelledby="buka-lagi" className="ss-fade-up p-5 flex flex-col gap-3">
      <h2 id="buka-lagi" className="text-lg font-bold font-display text-ink">Buka lagi sesi ini</h2>
      {content}
    </Panel>
  )
}
