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
        <p className="flex items-center gap-1.5 rounded-full border border-amber-200 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-900">
          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">rate_review</span>
          {klass.pending_review_count} sesi perlu tinjauan
        </p>
      )}
    </ClassCardBase>
  )
}
