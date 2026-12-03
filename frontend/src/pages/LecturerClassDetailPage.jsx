import { useCallback, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { EmptyState, ErrorState } from '../components/dashboard/SectionState'
import DashboardLayout from '../components/layout/DashboardLayout'
import AssignmentDialog from '../components/lecturer/AssignmentDialog'
import BackLink from '../components/ui/BackLink'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import ScenarioCardBase from '../components/ui/ScenarioCardBase'
import { useRequest } from '../hooks/useRequest'
import { getLecturerClass, removeAssignment } from '../services/lecturer'
import { completedStudents } from '../utils/lecturer'

const TABS = [
  { id: 'latihan', label: 'Latihan' },
  { id: 'mahasiswa', label: 'Mahasiswa' },
]
const th = 'px-4 h-9 font-bold'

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
    <div className="bg-white rounded-2xl border border-slate-100 shadow-xs">
      <div className="p-3 border-b border-slate-100">
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          maxLength={100}
          placeholder="Cari nama atau NPM"
          aria-label="Cari mahasiswa"
          className="w-full h-9 px-3 bg-slate-50 text-[#1e1a34] text-xs rounded-xl border border-slate-300 outline-none focus:bg-white focus:border-[#352f55] focus:ring-2 focus:ring-[#352f55]/40"
        />
      </div>
      <div className="overflow-auto rounded-b-2xl">
        <table className="w-full min-w-[480px] text-left text-xs">
          <caption className="sr-only">Daftar mahasiswa dan progres keseluruhan</caption>
          <thead>
            <tr className="bg-[#ede9fe] text-[#352f55]">
              <th scope="col" className={th}>Nama</th>
              <th scope="col" className={th}>NPM</th>
              <th scope="col" className={th}>Latihan selesai</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {shown.map((s) => (
              <tr key={s.user_id}>
                <th scope="row" className="px-4 py-3 font-semibold text-[#1e1a34]">{s.name}</th>
                <td className="px-4 py-3 text-slate-700">{s.npm || '-'}</td>
                <td className="px-4 py-3 text-slate-700">
                  {s.progress.filter((p) => p.status === 'completed').length} dari {scenarios.length}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {shown.length === 0 && <p className="p-4 text-xs text-slate-600">Tidak ada mahasiswa yang cocok.</p>}
      </div>
    </div>
  )
}

export default function LecturerClassDetailPage({ user, onLogout }) {
  const { classId } = useParams()
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'mahasiswa' ? 'mahasiswa' : 'latihan'
  const load = useCallback(() => getLecturerClass(classId), [classId])
  const { data, error, reload } = useRequest(load)

  const body = () => {
    if (data === undefined) {
      if (!error) return <p role="status" className="text-sm text-[#e6deff]">Memuat kelas...</p>
      if (error.status === 403 || error.status === 404) {
        return <EmptyState icon="school" title="Kelas tidak ditemukan">Kelas ini tidak ada, sudah nonaktif, atau bukan kelas yang kamu ampu.</EmptyState>
      }
      return <ErrorState message={`Kelas belum bisa dimuat. ${error.message}`} onRetry={reload} />
    }
    const info = data.class_info
    return (
      <>
        <div className="text-white">
          <span className="inline-block bg-[#ede9fe] text-[#352f55] text-[11px] px-2 py-0.5 rounded-full font-semibold">{info.academic_year}</span>
          <h1 className="text-xl font-bold font-display mt-1">{info.name}</h1>
          <p className="text-xs text-[#e6deff]">{info.student_count} mahasiswa · {info.scenario_count} latihan</p>
        </div>
        <div role="tablist" aria-label="Isi kelas" className="bg-white rounded-xl p-1 shadow-xs border border-slate-100 flex gap-0.5 w-fit">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setParams(t.id === 'latihan' ? {} : { tab: t.id }, { replace: true })}
              className={`min-h-9 px-4 text-xs font-semibold rounded-lg cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-[#352f55] ${
                tab === t.id ? 'bg-[#ede9fe] text-[#1e1a34] !font-bold' : 'text-slate-600 hover:bg-slate-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
        {tab === 'latihan' ? (
          <ExercisesTab classId={info.id} scenarios={data.scenarios} students={data.students} onChanged={reload} />
        ) : (
          <StudentsTab scenarios={data.scenarios} students={data.students} />
        )}
      </>
    )
  }

  return (
    <DashboardLayout user={user} onLogout={onLogout}>
      <div className="flex flex-col gap-3 w-full -my-2">
        <BackLink to="/dosen/kelas">Semua kelas</BackLink>
        {body()}
      </div>
    </DashboardLayout>
  )
}
