import ClassCardBase from '../ui/ClassCardBase'

/** Kartu kelas versi dosen: jumlah mahasiswa dan latihan, progres seluruh kelas, dan yang perlu tinjauan. */
export default function LecturerClassCard({ klass, index }) {
  return (
    <ClassCardBase
      klass={klass}
      index={index}
      to={`/dosen/kelas/${klass.id}`}
      subtitle={`${klass.student_count} mahasiswa · ${klass.scenario_count} latihan`}
      progress={{
        done: klass.completed_pairs,
        total: klass.total_pairs,
        unit: 'latihan-mahasiswa',
        emptyText: klass.scenario_count ? 'Belum ada mahasiswa' : 'Belum ada latihan',
      }}
    >
      {klass.pending_review_count > 0 && (
        <p className="text-[11px] font-semibold text-amber-800">{klass.pending_review_count} sesi perlu tinjauan</p>
      )}
    </ClassCardBase>
  )
}
