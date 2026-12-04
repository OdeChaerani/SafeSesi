import { useCallback, useState } from 'react'
import Table from '../../components/ui/Table'
import { useParams, useSearchParams } from 'react-router-dom'
import { EmptyState, ErrorState, LoadingText } from '../../components/dashboard/SectionState'
import AssignmentDialog from '../../components/lecturer/AssignmentDialog'
import BackLink from '../../components/ui/BackLink'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import InfoCard from '../../components/ui/InfoCard'
import ScenarioCardBase from '../../components/ui/ScenarioCardBase'
import { useRequest } from '../../hooks/useRequest'
import { getLecturerClass, removeAssignment } from '../../services/lecturer'
import { completedStudents } from '../../utils/lecturer'
import SearchInput from '../../components/ui/SearchInput'
import PageHeader from '../../components/ui/PageHeader'
import Tabs from '../../components/ui/Tabs'
import Panel from '../../components/ui/Panel'

const TABS = [
  { id: 'latihan', label: 'Latihan' },
  { id: 'mahasiswa', label: 'Mahasiswa' },
]

// Tab Latihan: satu kartu per penugasan.
function ExercisesTab({ classId, scenarios, students, onChanged }) {
  const [params, setParams] = useSearchParams()
  // ?tambah=ID dipakai saat kembali dari form "Buat skenario baru".
  const preselect = params.get('tambah')
  const [dialog, setDialog] = useState(() => (preselect ? {} : null))
  const [error, setError] = useState('')
  const close = () => {
    setDialog(null)
    if (preselect) setParams({}, { replace: true })
  }
  const remove = async (sc) => {
    if (!window.confirm(`Hapus "${sc.title}" dari kelas ini? Skenarionya tidak ikut terhapus.`)) return
    setError('')
    try {
      await removeAssignment(classId, sc.id)
      onChanged()
    } catch (err) {
      setError(err.message)
    }
  }
  const addButton = <Button icon="add" size="sm" className="min-h-9" onClick={() => setDialog({})}>Tambah latihan</Button>
  const modal = dialog && (
    <AssignmentDialog classId={classId} assignment={dialog.assignment} preselect={preselect} onClose={close} onSaved={() => { close(); onChanged() }} />
  )
  if (scenarios.length === 0) {
    return (
      <>
        <EmptyState icon="assignment" title="Belum ada latihan" action={addButton}>Belum ada skenario yang ditugaskan ke kelas ini.</EmptyState>
        {modal}
      </>
    )
  }
  return (
    <>
      <div className="flex justify-end">{addButton}</div>
      {error && <p role="alert" className="rounded-xl bg-rose-50 p-3 text-xs font-semibold text-rose-800">{error}</p>}
      {modal}
    <ul className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {scenarios.map((sc, index) => (
        <ScenarioCardBase
          key={sc.id}
          scenario={sc}
          titleId={`latihan-${sc.id}`}
          index={index}
          badge={
            sc.pending_review_count > 0 ? (
              <Badge variant="warning" icon="rate_review">{sc.pending_review_count} perlu tinjauan</Badge>
            ) : (
              <Badge icon="task_alt">Tidak ada yang menunggu</Badge>
            )
          }
          dueNote={sc.lock_after_due ? 'Dikunci setelah tenggat' : ''}
          action={
            <div className="flex flex-col gap-2">
              <Button to={`/dosen/kelas/${classId}/latihan/${sc.id}`} size="sm" iconRight="chevron_right" className="w-full min-h-9" aria-describedby={`latihan-${sc.id}`}>
                Lihat mahasiswa
              </Button>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" icon="event" className="flex-1 min-h-9" aria-describedby={`latihan-${sc.id}`} onClick={() => setDialog({ assignment: sc })}>
                  Atur tenggat
                </Button>
                <Button variant="ghost" size="sm" icon="delete" className="min-h-9" aria-describedby={`latihan-${sc.id}`} onClick={() => remove(sc)}>
                  Hapus
                </Button>
              </div>
            </div>
          }
        >
          <p className="text-[11px] text-slate-600">
            {sc.due_at ? '' : 'Tanpa tenggat · '}
            {completedStudents(students, sc.id)} dari {students.length} mahasiswa selesai
          </p>
        </ScenarioCardBase>
      ))}
    </ul>
    </>
  )
}

function StudentsTab({ scenarios, students }) {
  const [search, setSearch] = useState('')
  const needle = search.trim().toLowerCase()
  const shown = students.filter((s) => !needle || `${s.name} ${s.npm ?? ''}`.toLowerCase().includes(needle))
  if (students.length === 0) {
    return <EmptyState icon="group" title="Belum ada mahasiswa">Admin belum memasukkan mahasiswa ke kelas ini.</EmptyState>
  }
  return (
    <Panel round="2xl" >
      <div className="p-3 border-b border-slate-100">
        <SearchInput value={search} onChange={setSearch} placeholder="Cari nama atau NPM" label="Cari mahasiswa" />
      </div>
      <div className="overflow-auto rounded-b-2xl">
        <Table caption="Daftar mahasiswa dan progres keseluruhan" headers={['Nama', 'NPM', 'Latihan selesai']} className="min-w-[480px]">
          {shown.map((s) => (
            <tr key={s.user_id}>
              <th scope="row" className="px-4 py-3 font-semibold text-ink">{s.name}</th>
              <td className="px-4 py-3 text-slate-700">{s.npm || '-'}</td>
              <td className="px-4 py-3 text-slate-700">
                {s.progress.filter((p) => p.status === 'completed').length} dari {scenarios.length}
              </td>
            </tr>
          ))}
        </Table>
        {shown.length === 0 && <p className="p-4 text-xs text-slate-600">Tidak ada mahasiswa yang cocok.</p>}
      </div>
    </Panel>
  )
}

export default function LecturerClassDetailPage() {
  const { classId } = useParams()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'mahasiswa' ? 'mahasiswa' : 'latihan'
  const load = useCallback(() => getLecturerClass(classId), [classId])
  const { data, error, reload } = useRequest(load)

  const body = () => {
    if (data === undefined) {
      if (!error) return <LoadingText>Memuat kelas...</LoadingText>
      if (error.status === 403 || error.status === 404) {
        return <EmptyState icon="school" title="Kelas tidak ditemukan">Kelas ini tidak ada, sudah nonaktif, atau bukan kelas yang kamu ampu.</EmptyState>
      }
      return <ErrorState message={`Kelas belum bisa dimuat. ${error.message}`} onRetry={reload} />
    }
    const info = data.class_info
    return (
      <>
        <PageHeader title={info.name} eyebrow={info.academic_year} />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <InfoCard icon="group" label="Mahasiswa">{info.student_count}</InfoCard>
          <InfoCard icon="assignment" label="Latihan">{info.scenario_count}</InfoCard>
          <InfoCard icon="task_alt" label="Pengerjaan selesai">{info.completed_pairs} <span className="text-xs font-semibold text-slate-500">/ {info.total_pairs}</span></InfoCard>
          <InfoCard icon="rate_review" label="Perlu tinjauan">{info.pending_review_count}</InfoCard>
        </div>
        <Tabs
          items={TABS}
          value={tab}
          onChange={(id) => setParams(id === 'latihan' ? {} : { tab: id }, { replace: true })}
          label="Isi kelas"
          className="bg-white rounded-xl shadow-xs border border-slate-100 w-fit"
        />
        {tab === 'latihan' ? (
          <ExercisesTab classId={info.id} scenarios={data.scenarios} students={data.students} onChanged={reload} />
        ) : (
          <StudentsTab scenarios={data.scenarios} students={data.students} />
        )}
      </>
    )
  }

  return (
    <div className="flex flex-col gap-3 w-full -my-2">
      <BackLink to="/dosen/kelas">Semua kelas</BackLink>
      {body()}
    </div>
  )
}
