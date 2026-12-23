import Paged from '../../components/ui/Paged'
import UserAvatar from '../../components/ui/UserAvatar'
import { useCallback, useState } from 'react'
import RecapDialog from '../../components/lecturer/RecapDialog'
import ScoreCell from '../../components/lecturer/ScoreCell'
import Select from '../../components/ui/Select'
import { useParams, useSearchParams } from 'react-router-dom'
import { EmptyState, ErrorState } from '../../components/ui/SectionState'
import AssignmentDialog from '../../components/lecturer/AssignmentDialog'
import BackLink from '../../components/ui/BackLink'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import InfoCard from '../../components/ui/InfoCard'
import ScenarioCardBase from '../../components/ui/ScenarioCardBase'
import RowMenu from '../../components/admin/RowMenu'
import { useConfirm } from '../../hooks/useConfirm'
import { useRequest } from '../../hooks/useRequest'
import { useToasts } from '../../hooks/useToasts'
import { getClassRecap, getLecturerClass, removeAssignment } from '../../services/lecturer'
import { formatScore } from '../../utils/format'
import { completedStudents } from '../../utils/lecturer'
import { sortByDue } from '../../utils/dueDate'
import DueSortSelect from '../../components/ui/DueSortSelect'
import SearchInput from '../../components/ui/SearchInput'
import HeroBand from '../../components/ui/HeroBand'
import Tabs from '../../components/ui/Tabs'
import Panel from '../../components/ui/Panel'
import { Bone, CardGridSkeleton, HeroSkeleton, InfoCardsSkeleton, SkeletonShell, TableSkeleton, ToolbarSkeleton } from '../../components/ui/Skeleton'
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
  const addButton = <Button data-tour="dosen-latihan-tambah" icon="add" size="sm" className="!h-11" onClick={() => setDialog({})}>Tambah latihan</Button>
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
          kicker={`Latihan ${scenarios.findIndex((s) => s.id === sc.id) + 1}`}
          badge={
            sc.pending_review_count > 0 ? (
              <Badge variant="warning" icon="rate_review">{sc.pending_review_count} perlu tinjauan</Badge>
            ) : (
              <Badge icon="task_alt">Tidak ada yang menunggu</Badge>
            )
          }
          dueNote={sc.lock_after_due ? 'Dikunci setelah tenggat' : ''}
          menu={
            <RowMenu
              label={`Aksi latihan ${sc.title}`}
              items={[
                { label: 'Atur latihan', icon: 'event', onSelect: () => setDialog({ assignment: sc }) },
                { label: 'Hapus', icon: 'delete', danger: true, onSelect: () => remove(sc) },
              ]}
            />
          }
          action={
            <Button to={`/dosen/kelas/${classId}/latihan/${sc.id}`} size="sm" iconRight="chevron_right" className="w-full min-h-9" aria-describedby={`latihan-${sc.id}`}>
              Lihat progres
            </Button>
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

// Pengelompokan mahasiswa menurut nilainya, untuk filter tab Mahasiswa.
const NOT_GRADED = (s) => s.cells.some((c) => c.session_count > 0 && c.average == null)
const FILTERS = [
  { value: '', label: 'Semua mahasiswa', match: () => true },
  { value: 'perlu', label: 'Perlu dinilai', match: NOT_GRADED },
  { value: 'sudah', label: 'Sudah dinilai semua', match: (s) => s.cells.some((c) => c.average != null) && !NOT_GRADED(s) },
  { value: 'belum', label: 'Belum mengerjakan', match: (s) => s.cells.every((c) => c.session_count === 0) },
]

function StudentsTab({ classId }) {
  const [search, setSearch] = useState('')
  const [filter, setFilter] = useState('')
  const [detail, setDetail] = useState(false)
  const [exporting, setExporting] = useState(false)
  const load = useCallback(() => getClassRecap(classId), [classId])
  const { data: recap, error, reload } = useRequest(load)
  if (recap === undefined) {
    return error ? <ErrorState message={`Nilai mahasiswa belum bisa dimuat. ${error.message}`} onRetry={reload} /> : <SkeletonShell label="Memuat mahasiswa"><ToolbarSkeleton select /><TableSkeleton columns="minmax(12rem,2.4fr) repeat(3,minmax(6rem,1fr)) 6.5rem 6.5rem" cells={['identity', 'value', 'value', 'value', 'value', 'button']} /></SkeletonShell>
  }
  if (recap.students.length === 0) {
    return <EmptyState icon="group" title="Belum ada mahasiswa">Admin belum memasukkan mahasiswa ke kelas ini.</EmptyState>
  }
  const needle = search.trim().toLowerCase()
  const matchFilter = FILTERS.find((f) => f.value === filter).match
  const shown = recap.students.filter((s) => matchFilter(s) && (!needle || `${s.name} ${s.npm ?? ''}`.toLowerCase().includes(needle)))
  const several = recap.reviewers.length > 1
  const showDetail = detail && several
  const count = recap.scenarios.length
  // Lebar kolom nilai menyesuaikan jumlah latihan; bila sempit, tabel digeser ke samping.
  const columns = `minmax(12rem,2.4fr) repeat(${count}, minmax(${showDetail ? 8 : 6}rem,1fr)) 6.5rem 6.5rem`
  const minWidth = `${12 + count * (showDetail ? 8 : 6) + 13 + 2}rem`
  const grid = 'md:[grid-template-columns:var(--cols)] md:gap-3'
  return (
    <div className="flex flex-col gap-3">
      <div data-tour="dosen-mahasiswa-cari" role="search" className="flex flex-col sm:flex-row sm:items-center gap-2">
        <SearchInput className="flex-1" value={search} onChange={setSearch} placeholder="Cari nama atau NPM" label="Cari mahasiswa" />
        <Select className="!h-11 !rounded-full" value={filter} onChange={(e) => setFilter(e.target.value)} aria-label="Filter mahasiswa">
          {FILTERS.map((f) => <option key={f.value} value={f.value}>{`${f.label} (${recap.students.filter(f.match).length})`}</option>)}
        </Select>
        {several && (
          <Select className="!h-11 !rounded-full" value={detail ? 'detail' : 'rata'} onChange={(e) => setDetail(e.target.value === 'detail')} aria-label="Tampilan nilai">
            <option value="rata">Rata-rata saja</option>
            <option value="detail">Rata-rata + nilai tiap dosen</option>
          </Select>
        )}
        <Button data-tour="dosen-mahasiswa-unduh" icon="download" className="!h-11" onClick={() => setExporting(true)}>Unduh rekap</Button>
      </div>
      <Panel round="2xl" data-tour="dosen-mahasiswa-tabel">
        <div className="overflow-x-auto">
          <div style={{ '--cols': columns, '--min': minWidth }} className="md:min-w-[var(--min)]">
            {/* Judul kolom hanya hiasan visual; tiap baris sudah terbaca utuh oleh pembaca layar. */}
            <div aria-hidden="true" className={`hidden md:grid ${grid} px-5 py-3 rounded-t-2xl border-b border-slate-200 bg-brand-soft text-xs font-semibold text-brand text-center`}>
              <span className="text-left">Mahasiswa</span>
              {recap.scenarios.map((sc, i) => (
                <span key={sc.id} title={sc.title} className="flex min-w-0 flex-col">
                  <span>Latihan {i + 1}</span>
                  <span className="truncate text-[11px] font-normal text-brand/70">{sc.title}</span>
                </span>
              ))}
              <span>Rata-rata</span>
              <span>Aksi</span>
            </div>
            <p aria-live="polite" className="sr-only">{shown.length} mahasiswa ditampilkan</p>
            {shown.length === 0 ? (
              <p className="p-6 text-sm text-slate-600">Tidak ada mahasiswa yang cocok dengan pencarian atau filter.</p>
            ) : (
              <Paged items={shown} noun="mahasiswa" resetKey={`${needle}|${filter}`}>{(visible) => (
                <ul className="flex flex-col gap-1 p-1">
                  {visible.map((s, index) => (
                    <li
                      key={s.user_id}
                      style={{ animationDelay: `${index * 40}ms`, '--cols': columns }}
                      className={`ss-fade-up flex flex-col items-start gap-2 md:grid ${grid} md:items-center rounded-2xl px-4 py-3 transition duration-200 hover:-translate-y-0.5 hover:bg-white hover:shadow-[0_8px_20px_-8px_rgba(30,26,52,0.25)]`}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <UserAvatar user={{ id: s.user_id, name: s.name, photo_v: s.photo_v }} className="w-11 h-11 text-sm" />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-ink break-words">{s.name}</p>
                          <p className="text-xs text-slate-600">{s.npm || '-'}</p>
                        </div>
                      </div>
                      {s.cells.map((cell, i) => (
                        <div key={cell.scenario_id} className="flex items-baseline gap-1.5 md:justify-center min-w-0">
                          <span className="text-[11px] text-slate-600 md:hidden">Latihan {i + 1}:</span>
                          <ScoreCell cell={cell} detail={showDetail} reviewers={recap.reviewers} />
                        </div>
                      ))}
                      <p className="text-sm font-bold text-ink md:text-center">
                        <span className="text-[11px] font-normal text-slate-600 md:hidden">Rata-rata: </span>
                        {s.average != null ? formatScore(s.average) : <span className="text-xs font-normal text-slate-600">-</span>}
                      </p>
                      <Button to={`/dosen/kelas/${classId}/mahasiswa/${s.user_id}`} variant="outline" size="sm" className="min-h-8 justify-center md:w-full" aria-label={`Detail nilai ${s.name}`}>
                        Detail
                      </Button>
                    </li>
                  ))}
                </ul>
              )}</Paged>
            )}
          </div>
        </div>
      </Panel>
      {exporting && <RecapDialog classId={classId} onClose={() => setExporting(false)} />}
    </div>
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
        <div data-tour="dosen-detail-tabs">
          <Tabs
            items={TABS}
            value={tab}
            onChange={(id) => setParams(id === 'latihan' ? {} : { tab: id }, { replace: true })}
            label="Isi kelas"
            stretch
            className="bg-white rounded-full border border-slate-200"
          />
        </div>
        <div data-tour="dosen-detail-isi" className="flex flex-col gap-3">
        {tab === 'latihan' ? (
          <ExercisesTab classId={info.id} scenarios={data.scenarios} students={data.students} onChanged={reload} />
        ) : (
          <StudentsTab classId={info.id} />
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
