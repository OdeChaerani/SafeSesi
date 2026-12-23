import { formatScore } from '../../utils/format'

/**
 * Nilai satu latihan milik satu mahasiswa (cell dari /lecturer/classes/{id}/recap). Rata-rata semua dosen penilai;
 * detail = tambahkan nilai tiap dosen di bawahnya. Yang belum dinilai ditulis, bukan 0.
 */
export default function ScoreCell({ cell, detail = false, reviewers = [] }) {
  if (cell.average == null) {
    return <span className="text-xs text-slate-600">{cell.session_count > 0 ? 'Belum dinilai' : '-'}</span>
  }
  const names = new Map(reviewers.map((r) => [r.id, r.name]))
  return (
    <span className="flex flex-col items-start md:items-center min-w-0">
      <b className="text-sm text-ink">{formatScore(cell.average)}</b>
      {detail && cell.scores.map((s) => (
        <span key={s.reviewer_id} className="max-w-full truncate text-[11px] text-slate-600" title={`${names.get(s.reviewer_id)}: ${formatScore(s.score)}`}>
          {names.get(s.reviewer_id)} {formatScore(s.score)}
        </span>
      ))}
    </span>
  )
}
