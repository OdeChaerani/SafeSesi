import { useNavigate } from 'react-router-dom'
import { formatRemaining, isFinished, isLocked, isOverdue, isPastDue } from '../../utils/dueDate'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import ScenarioCardBase from '../ui/ScenarioCardBase'
import Tooltip from '../ui/Tooltip'

/** Lencana status: sesi yang belum diakhiri didahulukan; selain itu jumlah sesi selesai. */
function StatusBadge({ scenario }) {
  if (scenario.active_session_id) {
    return <Badge variant="warning" icon="play_circle">Sedang berjalan</Badge>
  }
  if (scenario.completed_attempts > 0) {
    // Latihan kelas punya batas dari dosen: tampilkan terpakai/diizinkan (percobaan x sesi per percobaan).
    const allowed = scenario.max_attempts != null ? scenario.max_attempts * (scenario.required_sessions ?? 1) : null
    return <Badge variant="success" icon="check_circle">Sudah dicoba · {allowed != null ? `${scenario.completed_attempts}/${allowed}` : scenario.completed_attempts} sesi selesai</Badge>
  }
  return <Badge icon="radio_button_unchecked">Belum dicoba</Badge>
}

/** Kartu skenario versi mahasiswa: latihan mandiri, atau latihan kelas (yang punya tenggat: scenario.due_at). */
export default function ScenarioCard({ scenario, index, onStart }) {
  const navigate = useNavigate()
  const titleId = `skenario-${scenario.id}`
  const late = isOverdue(scenario) // merah: tenggat lewat dan sesi yang diminta dosen belum lengkap
  const dueNote = late ? 'Terlambat' : scenario.due_at && !isPastDue(scenario) && !(scenario.completed_attempts > 0) ? formatRemaining(scenario.due_at) : ''
  const locked = isLocked(scenario)
  const finished = isFinished(scenario)

  return (
    <ScenarioCardBase
      scenario={scenario}
      titleId={titleId}
      index={index}
      badge={
        <div className="flex flex-wrap items-center gap-1.5">
          <StatusBadge scenario={scenario} />
          {(locked || finished) && (
            <Tooltip text={locked ? 'Tenggat sudah lewat' : 'Semua percobaan dan sesi sudah terpakai'}>
              <Badge variant="neutral" icon="lock">Ditutup</Badge>
            </Tooltip>
          )}
        </div>
      }
      late={late}
      dueNote={dueNote}
      action={
        locked || finished ? (
          // Tenggat lewat (terkunci) atau semua percobaan dan sesi terpakai: latihan baru ditutup, tetapi sesi yang sudah selesai tetap bisa dilihat hasilnya.
          scenario.last_completed_session_id ? (
            <Button size="sm" icon="insights" variant="outline" className="w-full min-h-9" aria-describedby={titleId} onClick={() => navigate(`/evaluasi/${scenario.last_completed_session_id}`)}>
              Lihat hasil
            </Button>
          ) : (
            <Button size="sm" icon="lock" variant="outline" disabled className="w-full min-h-9" aria-describedby={titleId}>
              Tenggat lewat
            </Button>
          )
        ) : (
          <Button size="sm" iconRight="play_arrow" className="w-full min-h-9" aria-describedby={titleId} onClick={() => onStart(scenario.id)}>
            Mulai latihan
          </Button>
        )
      }
    />
  )
}
