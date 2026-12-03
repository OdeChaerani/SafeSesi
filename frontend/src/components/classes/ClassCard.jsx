import ClassCardBase from '../ui/ClassCardBase'

/** Kartu kelas versi mahasiswa: dosen pengampu dan progres latihan sendiri. */
export default function ClassCard({ klass, index }) {
  return (
    <ClassCardBase
      klass={klass}
      index={index}
      to={`/kelas-saya/${klass.id}`}
      subtitle={klass.lecturers.join(', ') || 'Dosen belum ditetapkan'}
      progress={{ done: klass.completed_count, total: klass.scenario_count, unit: 'latihan', emptyText: 'Belum ada latihan' }}
    />
  )
}
