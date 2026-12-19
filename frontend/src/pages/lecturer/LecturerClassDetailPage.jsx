import Paged from '../../components/ui/Paged'
import UserAvatar from '../../components/ui/UserAvatar'
import { useCallback, useState } from 'react'
import Table from '../../components/ui/Table'
import { useParams, useSearchParams } from 'react-router-dom'
import { EmptyState, ErrorState } from '../../components/ui/SectionState'
import AssignmentDialog from '../../components/lecturer/AssignmentDialog'
import BackLink from '../../components/ui/BackLink'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import InfoCard from '../../components/ui/InfoCard'
import ScenarioCardBase from '../../components/ui/ScenarioCardBase'
import { useConfirm } from '../../hooks/useConfirm'
import { useRequest } from '../../hooks/useRequest'
import { useToasts } from '../../hooks/useToasts'
import { getLecturerClass, removeAssignment } from '../../services/lecturer'
import { completedStudents } from '../../utils/lecturer'
import { sortByDue } from '../../utils/dueDate'
import DueSortSelect from '../../components/ui/DueSortSelect'
import SearchInput from '../../components/ui/SearchInput'
import HeroBand from '../../components/ui/HeroBand'
import Tabs from '../../components/ui/Tabs'
import Panel from '../../components/ui/Panel'
import { Bone, CardGridSkeleton, HeroSkeleton, InfoCardsSkeleton, SkeletonShell, ToolbarSkeleton } from '../../components/ui/Skeleton'
const TABS = [
  { id: 'latihan', label: 'Latihan' },
  { id: 'mahasiswa', label: 'Mahasiswa' },
]

// Tab Latihan: satu kartu per penugasan.
function ExercisesTab({ classId, scenarios, students, onChanged }) {
  const confirm = useConfirm()
  const { addToast } = useToasts()
  const [params, setParams] = useSearchParams()
  // ?tambah=ID dipakai saat kembali dari form "Buat skenario baru".
  const preselect = params.get('tambah')
  const [dialog, setDialog] = useState(() => (preselect ? {} : null))
  const [search, setSearch] = useState('')
  const [order, setOrder] = useState('dekat')
  const needle = search.trim().toLowerCase()
  const shown = sortByDue(scenarios.filter((s) => !needle || `${s.title} ${s.client_name ?? ''}`.toLowerCase().includes(needle)), order)
  const close = () => {
    setDialog(null)
    if (preselect) setParams({}, { replace: true })
  }
  const remove = async (sc) => {
    if (!(await confirm({ title: 'Hapus dari kelas?', message: `"${sc.title}" akan dihapus dari kelas ini. Skenarionya tidak ikut terhapus.`, confirmLabel: 'Hapus', danger: true }))) return
    try {
      await removeAssignment(classId, sc.id)
      addToast('success', `"${sc.title}" dihapus dari kelas.`)
      onChanged()
    } catch (err) {
      addToast('error', err.message)
    }
  }
  const addButton = <Button data-tour="dosen-latihan-tambah" icon="add" size="sm" className="min-h-9" onClick={() => setDialog({})}>Tambah latihan</Button>
  const modal = dialog && (
    <AssignmentDialog
      classId={classId}
      assignment={dialog.assignment}
      preselect={preselect}
      onClose={close}
      onSaved={() => {
        const isEdit = Boolean(dialog.assignment)
        close()
        addToast('success', isEdit ? 'Pengaturan latihan diperbarui.' : 'Latihan ditambahkan ke kelas.')
        onChanged()
      }}
    />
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
      <div data-tour="dosen-detail-cari" className="flex flex-wrap items-center gap-2">
        <SearchInput className="flex-1 min-w-[14rem]" value={search} onChange={setSearch} placeholder="Cari judul atau nama klien" label="Cari latihan" />
        <DueSortSelect value={order} onChange={setOrder} label="Urutkan latihan" />
        {addButton}
      </div>
      <p aria-live="polite" className="sr-only">{shown.length} latihan ditampilkan</p>
      {shown.length === 0 && <p className="text-sm text-onpage-muted">Tidak ada latihan yang cocok.</p>}
      {modal}
    <ul data-tour="dosen-detail-latihan" className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {shown.map((sc, index) => (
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
                  Atur latihan
                </Button>
                <Button variant="ghost" size="sm" icon="delete" className="min-h-9" aria-describedby={`latihan-${sc.id}`} onClick={() => remove(sc)}>
                  Hapus
                </Button>
              </div>
            </div>
          }
        >
          {!sc.due_at && (
            <p className="flex w-fit items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-[11px] text-slate-700">
              <span className="material-symbols-outlined !text-[14px]" aria-hidden="true">event_available</span>
              Tanpa tenggat
            </p>
          )}
          <dl className="grid grid-cols-2 divide-x divide-slate-200 rounded-xl border border-slate-200 text-center">
            {[
              [sc.required_sessions, 'sesi per percobaan'],
              [`${completedStudents(students, sc.id)}/${students.length}`, 'mahasiswa selesai'],
            ].map(([value, label]) => (
              <div key={label} className="px-1.5 py-2 min-w-0">
                <dd className="text-sm font-bold text-ink">{value}</dd>
                <dt className="text-[10px] leading-tight text-slate-600">{label}</dt>
              </div>
            ))}
          </dl>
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
      <Paged items={shown} noun="mahasiswa" resetKey={needle}>{(visible) => (
      <div className="overflow-auto">
        <Table caption="Daftar mahasiswa dan progres keseluruhan" headers={['Nama', 'NPM', 'Latihan selesai']} className="min-w-[480px]">
          {visible.map((s) => (
            <tr key={s.user_id}>
              <th scope="row" className="px-4 py-3 font-semibold text-ink">
                <span className="flex items-center gap-2.5">
                  <UserAvatar user={{ id: s.user_id, name: s.name, photo_v: s.photo_v }} className="w-8 h-8 text-xs" />
                  {s.name}
                </span>
              </th>
              <td className="px-4 py-3 text-slate-700">{s.npm || '-'}</td>
              <td className="px-4 py-3 text-slate-700">
                {s.progress.filter((p) => p.status === 'completed').length} dari {scenarios.length}
              </td>
            </tr>
          ))}
        </Table>
        {shown.length === 0 && <p className="p-4 text-xs text-slate-600">Tidak ada mahasiswa yang cocok.</p>}
      </div>
      )}</Paged>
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
      if (!error) return <SkeletonShell label="Memuat kelas"><HeroSkeleton band="h-[6.5rem]" /><InfoCardsSkeleton /><Bone className="h-11 w-44 rounded-full" /><ToolbarSkeleton select /><CardGridSkeleton tall /></SkeletonShell>
      if (error.status === 403 || error.status === 404) {
        return <EmptyState icon="school" title="Kelas tidak ditemukan">Kelas ini tidak ada, sudah nonaktif, atau bukan kelas yang diampu.</EmptyState>
      }
      return <ErrorState message={`Kelas belum bisa dimuat. ${error.message}`} onRetry={reload} />
    }
    const info = data.class_info
    return (
      <>
        <Panel as="header" round="2xl" data-tour="dosen-detail-header" className="ss-fade-up overflow-hidden">
          <HeroBand
            media={
              <span className="w-16 h-16 shrink-0 rounded-full bg-white text-brand flex items-center justify-center">
                <span className="material-symbols-outlined !text-[32px]" aria-hidden="true">school</span>
              </span>
            }
            action={<Badge variant="neutral" size="md" icon="calendar_month">{info.academic_year}</Badge>}
          >
            <h1 className="text-xl md:text-2xl font-bold font-display text-ink break-words">{info.name}</h1>
            <p className="text-xs text-slate-700">Atur latihan, tenggat, dan lihat kemajuan mahasiswa.</p>
          </HeroBand>
        </Panel>
        <div data-tour="dosen-detail-ringkasan" className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          <InfoCard icon="group" label="Mahasiswa">{info.student_count}</InfoCard>
          <InfoCard icon="assignment" tone="cream" label="Latihan">{info.scenario_count}</InfoCard>
          <InfoCard icon="task_alt" label="Pengerjaan selesai">{info.completed_pairs} <span className="text-xs font-semibold text-slate-500">/ {info.total_pairs}</span></InfoCard>
          <InfoCard icon="rate_review" tone="pink" label="Perlu tinjauan">{info.pending_review_count}</InfoCard>
        </div>
        <div data-tour="dosen-detail-tabs" className="w-fit">
          <Tabs
            items={TABS}
            value={tab}
            onChange={(id) => setParams(id === 'latihan' ? {} : { tab: id }, { replace: true })}
            label="Isi kelas"
            className="bg-white rounded-full border border-slate-200 w-fit"
          />
        </div>
        <div data-tour="dosen-detail-isi" className="flex flex-col gap-3">
        {tab === 'latihan' ? (
          <ExercisesTab classId={info.id} scenarios={data.scenarios} students={data.students} onChanged={reload} />
        ) : (
          <StudentsTab scenarios={data.scenarios} students={data.students} />
        )}
        </div>
      </>
    )
  }

  return (
    <div className="flex flex-col gap-3 w-full -my-2">
      <BackLink to="/dosen/kelas" />
      {body()}
    </div>
  )
}
