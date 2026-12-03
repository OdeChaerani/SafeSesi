import { formatRemaining, isLate, isLocked, isPastDue } from '../../utils/dueDate'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import ScenarioCardBase from '../ui/ScenarioCardBase'

/** Lencana status: sesi yang belum diakhiri didahulukan; selain itu jumlah sesi selesai. */
function StatusBadge({ scenario }) {
  if (scenario.active_session_id) {
    return <Badge variant="warning" icon="play_circle">Sedang berjalan</Badge>
  }
  if (scenario.completed_attempts > 0) {
    return <Badge variant="success" icon="check_circle">Sudah dicoba · {scenario.completed_attempts} sesi selesai</Badge>
  }
  return <Badge icon="radio_button_unchecked">Belum dicoba</Badge>
}

/** Kartu skenario versi mahasiswa: latihan mandiri, atau latihan kelas (yang punya tenggat: scenario.due_at). */
export default function ScenarioCard({ scenario, index, onStart }) {
  const titleId = `skenario-${scenario.id}`
  const late = isLate(scenario)
  const dueNote = late ? 'Terlambat' : scenario.due_at && !isPastDue(scenario) && !(scenario.completed_attempts > 0) ? formatRemaining(scenario.due_at) : ''

  return (
    <ScenarioCardBase
      scenario={scenario}
      titleId={titleId}
      index={index}
      badge={<StatusBadge scenario={scenario} />}
      late={late}
      dueNote={dueNote}
      action={
        isLocked(scenario) ? (
          <Button size="sm" icon="lock" variant="outline" disabled className="w-full min-h-9" aria-describedby={titleId}>
            Tenggat lewat
          </Button>
        ) : (
          <Button size="sm" iconRight="play_arrow" className="w-full min-h-9" aria-describedby={titleId} onClick={() => onStart(scenario.id)}>
            Mulai latihan
          </Button>
        )
      }
    />
  )
}
