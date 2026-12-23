import Paged from '../../components/ui/Paged'
import { formatNip } from '../../utils/format'
import Tabs from '../../components/ui/Tabs'
import BackLink from '../../components/ui/BackLink'
import Table from '../../components/ui/Table'
import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import ClassFormModal from '../../components/admin/ClassFormModal'
import MemberPicker from '../../components/admin/MemberPicker'
import { ErrorState } from '../../components/ui/SectionState'
import Button from '../../components/ui/Button'
import { useToasts } from '../../hooks/useToasts'
import {
  activateClass,
  deactivateClass,
  listClasses,
  listClassMembers,
  removeClassMember,
} from '../../services/admin'
import HeroBand from '../../components/ui/HeroBand'
import Panel from '../../components/ui/Panel'
import {  } from '../../components/ui/SectionState'
import { Bone, HeroSkeleton, RowsSkeleton, SkeletonShell } from '../../components/ui/Skeleton'
import Tooltip from '../../components/ui/Tooltip'
const TABS = [
  { id: 'anggota', label: 'Anggota' },
  { id: 'mahasiswa', label: 'Tambah mahasiswa', tour: 'admin-detail-tab-mahasiswa' },
  { id: 'dosen', label: 'Tambah dosen' },
]

function ClassDetail({ cls, onChanged, addToast }) {
  const [members, setMembers] = useState(null)
  const [membersError, setMembersError] = useState(null)
  const [tab, setTab] = useState('anggota')
  const [isEditOpen, setIsEditOpen] = useState(false)

  const fail = useCallback((message) => addToast('error', message), [addToast])

  const loadMembers = useCallback(() => {
    listClassMembers(cls.id)
      .then((list) => { setMembers(list); setMembersError(null) })
      .catch((err) => setMembersError(err.message))
  }, [cls.id])

  useEffect(() => {
    loadMembers()
  }, [loadMembers])

  const changed = (message) => {
    if (message) addToast('success', message)
    loadMembers()
    onChanged()
  }

  const added = (n, noun) => {
    if (n === 0) addToast('warning', `Semua ${noun} yang dimasukkan sudah menjadi anggota kelas.`)
    else changed(`${n} ${noun} dimasukkan.`)
  }

  const toggleActive = async () => {
    try {
      await (cls.active ? deactivateClass : activateClass)(cls.id)
      changed(cls.active ? 'Kelas dinonaktifkan. Anggota dan sesi lamanya tetap tersimpan.' : 'Kelas diaktifkan kembali.')
    } catch (err) {
      fail(err.message)
    }
  }

  const remove = async (m) => {
    try {
      await removeClassMember(cls.id, m.user_id)
      changed(`${m.name} dikeluarkan dari kelas.`)
    } catch (err) {
      fail(err.message)
    }
  }

  const memberIds = new Set((members ?? []).map((m) => m.user_id))

  return (
    <section aria-label={`Kelas ${cls.name}`} className="flex flex-col gap-3">
      <Panel as="header" round="2xl" data-tour="admin-detail-header" className="ss-fade-up overflow-hidden">
        <HeroBand
          media={
            <span className="w-16 h-16 shrink-0 rounded-full bg-white text-brand flex items-center justify-center">
              <span className="material-symbols-outlined !text-[32px]" aria-hidden="true">school</span>
            </span>
          }
          action={
            <div className="flex gap-2">
          {cls.active && (
            <Button variant="outline" size="sm" icon="edit" onClick={() => setIsEditOpen(true)} className="min-h-9">Ubah</Button>
          )}
          <Button variant={cls.active ? 'danger' : 'secondary'} size="sm" icon={cls.active ? 'block' : 'undo'} onClick={toggleActive} className="min-h-9">
            {cls.active ? 'Nonaktifkan' : 'Aktifkan lagi'}
          </Button>
            </div>
          }
        >
          <h1 className="text-xl md:text-2xl font-bold font-display text-ink break-words">{cls.name}</h1>
          <p className="text-xs text-slate-700">{cls.academic_year} · {cls.lecturer_count} dosen · {cls.student_count} mahasiswa</p>
        </HeroBand>
      </Panel>

      {cls.active ? (
        <div data-tour="admin-detail-tabs" className="w-fit max-w-full">
          <Tabs items={TABS} value={tab} onChange={setTab} label="Isi kelas" className="bg-white rounded-full border border-slate-200 w-fit max-w-full" />
        </div>
      ) : (
        <p className="rounded-2xl bg-cream p-3 text-xs text-ink">Kelas nonaktif. Aktifkan lagi untuk mengubah anggotanya.</p>
      )}

      <Panel round="2xl" data-tour="admin-detail-isi" className="overflow-hidden">
      {(tab === 'anggota' || !cls.active) && (
        <div role="tabpanel">
          {membersError ? (
            <ErrorState message={`Anggota belum bisa dimuat. ${membersError}`} onRetry={loadMembers} plain compact />
          ) : members === null ? (
            <SkeletonShell label="Memuat anggota" className="w-full"><RowsSkeleton rows={4} panel={false} /></SkeletonShell>
          ) : members.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-600">Belum ada anggota. Buka tab Tambah mahasiswa atau Tambah dosen.</p>
          ) : (
            ['lecturer', 'student'].map((role) => {
              const group = members.filter((m) => m.role === role)
              if (group.length === 0) return null
              return (
                <div key={role}>
                  <h3 className="px-3 pt-3 pb-2 text-xs font-bold text-ink">{role === 'lecturer' ? 'Dosen' : 'Mahasiswa'} ({group.length})</h3>
                  <Paged items={group} noun={role === 'lecturer' ? 'dosen' : 'mahasiswa'}>{(visible) => (
                  <div className="overflow-auto">
                    <Table caption={`${role === 'lecturer' ? 'Dosen' : 'Mahasiswa'} kelas ini`} headers={['Nama', role === 'lecturer' ? 'NIP' : 'NPM', 'Email']} actions cell="px-3" cols={['w-[30%]', 'w-[28%]', 'w-[34%]', 'w-[8%]']} className="min-w-[720px] table-fixed">
                      {visible.map((m) => (
                        <tr key={m.user_id} className="hover:bg-slate-50">
                          <td className="px-3 py-2 font-semibold text-ink">{m.name}</td>
                          <td className="px-3 py-2 text-slate-700 whitespace-nowrap">{(role === 'lecturer' ? formatNip(m.nip) : m.npm) || '-'}</td>
                          <td className="px-3 py-2 text-slate-700 break-all">{m.email}</td>
                          <td className="px-3 py-1 text-right">
                            {cls.active && (
                              <Tooltip text="Keluarkan dari kelas" decorative focusable={false}><Button variant="ghost" size="sm" icon="person_remove" aria-label={`Keluarkan ${m.name}`} onClick={() => remove(m)} className="w-8 h-8 !px-0" /></Tooltip>
                            )}
                          </td>
                        </tr>
                      ))}
                    </Table>
                  </div>
                  )}</Paged>
                </div>
              )
            })
          )}
        </div>
      )}

      {cls.active && tab === 'mahasiswa' && (
        <div role="tabpanel"><MemberPicker classId={cls.id} role="student" memberIds={memberIds} onAdded={added} onError={fail} /></div>
      )}
      {cls.active && tab === 'dosen' && (
        <div role="tabpanel"><MemberPicker classId={cls.id} role="lecturer" memberIds={memberIds} onAdded={added} onError={fail} /></div>
      )}
      </Panel>
      {isEditOpen && (
        <ClassFormModal
          cls={cls}
          onClose={() => setIsEditOpen(false)}
          onSaved={() => {
            setIsEditOpen(false)
            changed('Kelas diperbarui.')
          }}
        />
      )}
    </section>
  )
}

export default function AdminClassDetailPage() {
  const { classId } = useParams()
  const [cls, setCls] = useState(undefined) // undefined = memuat, null = tidak ada
  const { addToast } = useToasts()

  const reload = useCallback(() => {
    listClasses(true)
      .then((all) => setCls(all.find((c) => String(c.id) === classId) ?? null))
      .catch((err) => addToast('error', err.message))
  }, [classId, addToast])

  useEffect(() => {
    reload()
  }, [reload])

  return (
    <>
      <div className="flex flex-col gap-3 w-full -my-2">
        <BackLink to="/admin/kelas" />
        {cls === undefined && <SkeletonShell label="Memuat kelas"><HeroSkeleton /><Bone className="h-10 w-64 rounded-full" /><RowsSkeleton /></SkeletonShell>}
        {cls === null && <p className="bg-white rounded-2xl p-6 text-sm text-slate-600">Kelas tidak ditemukan.</p>}
        {cls && <ClassDetail key={cls.id} cls={cls} onChanged={reload} addToast={addToast} />}
      </div>
    </>
  )
}
