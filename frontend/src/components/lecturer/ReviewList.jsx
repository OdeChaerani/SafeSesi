import { formatDateTime, formatDuration } from '../../utils/format'
import { EVALUATION_LABELS } from '../../utils/lecturer'
import { StatusBadge } from '../history/SessionRow'
import Avatar from '../ui/Avatar'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import ListRow from '../ui/ListRow'
import Panel from '../ui/Panel'

export function EvaluationBadge({ status }) {
  const label = EVALUATION_LABELS[status]
  return <Badge variant={label.variant}>{label.text}</Badge>
}

export function ReviewStatus({ session }) {
  const others = session.reviewer_count - (session.reviewed_by_me ? 1 : 0)
  return (
    <>
      <Badge variant={session.reviewed_by_me ? 'success' : 'warning'}>{session.reviewed_by_me ? 'Sudah ditinjau' : 'Perlu tinjauan'}</Badge>
      {others > 0 && <span className="block text-[11px] text-slate-600 mt-0.5">{others} dosen lain sudah meninjau</span>}
    </>
  )
}

export function ReviewLink({ sessionId, label }) {
  return (
    <Button to={`/evaluasi/${sessionId}`} variant="outline" size="sm" icon="arrow_forward" className="min-h-8 whitespace-nowrap" aria-label={`Tinjau sesi ${label}`}>
      Tinjau
    </Button>
  )
}

/** Sesi yang perlu tinjauan (Beranda), bergaya daftar riwayat mahasiswa. */
export default function ReviewList({ items }) {
  return (
    <Panel as="ul" round="2xl" className="overflow-hidden divide-y divide-slate-100">
      {items.map((s, index) => (
        <ListRow
          key={s.id}
          delay={index * 40}
          leading={<Avatar name={s.student_name} />}
          title={s.student_name}
          meta={[
            s.scenario_title,
            s.class_name,
            s.ended_at && formatDateTime(s.ended_at),
            s.duration_seconds != null && `Durasi ${formatDuration(s.duration_seconds)}`,
          ]
            .filter(Boolean)
            .map((detail, i) => (
              <span key={i}>{i > 0 && '· '}{detail}</span>
            ))}
        >
          <StatusBadge status="completed" evaluationStatus={s.evaluation_status} />
          <ReviewLink sessionId={s.id} label={`${s.student_name}, ${s.scenario_title}`} />
        </ListRow>
      ))}
    </Panel>
  )
}
