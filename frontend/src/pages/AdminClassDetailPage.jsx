import { useCallback, useEffect, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import DashboardLayout from '../components/layout/DashboardLayout'
import ClassFormModal from '../components/admin/ClassFormModal'
import MemberPicker from '../components/admin/MemberPicker'
import Button from '../components/ui/Button'
import Toasts from '../components/ui/Toasts'
import { useToasts } from '../hooks/useToasts'
import {
  activateClass,
  deactivateClass,
  listClasses,
  listClassMembers,
  removeClassMember,
} from '../services/admin'

const TABS = [
  { id: 'anggota', label: 'Anggota' },
  { id: 'mahasiswa', label: 'Tambah mahasiswa' },
  { id: 'dosen', label: 'Tambah dosen' },
]

function ClassDetail({ cls, onChanged, addToast }) {
  const [members, setMembers] = useState(null)
  const [tab, setTab] = useState('anggota')
  const [isEditOpen, setIsEditOpen] = useState(false)

  const fail = useCallback((message) => addToast('error', message), [addToast])

  const loadMembers = useCallback(() => {
    listClassMembers(cls.id).then(setMembers).catch((err) => fail(err.message))
  }, [cls.id, fail])

  useEffect(() => {
    loadMembers()
  }, [loadMembers])

  const changed = (message) => {
    if (message) addToast('success', message)
    loadMembers()
    onChanged()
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
    <section className="bg-white rounded-2xl shadow-xs border border-slate-100" aria-label={`Kelas ${cls.name}`}>
      <div className="flex flex-wrap items-center justify-between gap-2 p-3">
        <div>
          <h2 className="text-base font-bold text-[#1e1a34]">{cls.name}</h2>
          <p className="text-xs text-slate-600">{cls.academic_year} · {cls.lecturer_count} dosen · {cls.student_count} mahasiswa</p>
        </div>
        <div className="flex gap-2">
          {cls.active && (
            <Button variant="outline" size="sm" icon="edit" onClick={() => setIsEditOpen(true)} className="min-h-9">Ubah</Button>
          )}
          <Button variant={cls.active ? 'danger' : 'secondary'} size="sm" icon={cls.active ? 'block' : 'undo'} onClick={toggleActive} className="min-h-9">
            {cls.active ? 'Nonaktifkan' : 'Aktifkan lagi'}
          </Button>
        </div>
      </div>

      {cls.active ? (
        <div role="tablist" aria-label="Isi kelas" className="flex gap-1 px-3 border-b border-slate-200">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={`px-3 py-2 text-xs font-bold cursor-pointer border-b-2 -mb-px transition ${tab === t.id ? 'border-[#352f55] text-[#352f55]' : 'border-transparent text-slate-500 hover:text-[#352f55]'}`}
            >
              {t.label}
            </button>
          ))}
        </div>
      ) : (
        <p className="p-3 border-t border-slate-100 text-xs text-slate-600">Kelas nonaktif. Aktifkan lagi untuk mengubah anggotanya.</p>
      )}

      {(tab === 'anggota' || !cls.active) && (
        <div role="tabpanel">
          {members === null ? (
            <p className="p-3 text-xs text-slate-600">Memuat anggota...</p>
          ) : members.length === 0 ? (
            <p className="p-6 text-center text-xs text-slate-600">Belum ada anggota. Buka tab Tambah mahasiswa atau Tambah dosen.</p>
          ) : (
            ['lecturer', 'student'].map((role) => {
              const group = members.filter((m) => m.role === role)
              if (group.length === 0) return null
              return (
                <div key={role}>
                  <h3 className="px-3 pt-3 pb-2 text-xs font-bold text-[#1e1a34]">{role === 'lecturer' ? 'Dosen' : 'Mahasiswa'} ({group.length})</h3>
                  <div className="overflow-auto">
                    <table className="w-full min-w-[560px] table-fixed text-left text-xs">
                      <caption className="sr-only">{role === 'lecturer' ? 'Dosen' : 'Mahasiswa'} kelas ini</caption>
                      <colgroup>
                        <col className="w-[34%]" />
                        <col className="w-[22%]" />
                        <col className="w-[36%]" />
                        <col className="w-[8%]" />
                      </colgroup>
                      <thead>
                        <tr className="bg-[#ede9fe] text-[#352f55]">
                          {['Nama', role === 'lecturer' ? 'NIP' : 'NPM', 'Email'].map((h) => (
                            <th key={h} scope="col" className="px-3 h-9 font-bold">{h}</th>
                          ))}
                          <th scope="col" className="px-3 h-9"><span className="sr-only">Aksi</span></th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {group.map((m) => (
                          <tr key={m.user_id} className="hover:bg-slate-50">
                            <td className="px-3 py-2 font-semibold text-[#1e1a34]">{m.name}</td>
                            <td className="px-3 py-2 text-slate-700">{(role === 'lecturer' ? m.nip : m.npm) || '-'}</td>
                            <td className="px-3 py-2 text-slate-700 break-all">{m.email}</td>
                            <td className="px-3 py-1 text-right">
                              {cls.active && (
                                <Button variant="ghost" size="sm" icon="person_remove" aria-label={`Keluarkan ${m.name}`} title="Keluarkan dari kelas" onClick={() => remove(m)} className="w-8 h-8 !px-0" />
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )
            })
          )}
        </div>
      )}

      {cls.active && tab === 'mahasiswa' && (
        <div role="tabpanel"><MemberPicker classId={cls.id} role="student" memberIds={memberIds} onAdded={(n, noun) => changed(`${n} ${noun} dimasukkan.`)} onError={fail} /></div>
      )}
      {cls.active && tab === 'dosen' && (
        <div role="tabpanel"><MemberPicker classId={cls.id} role="lecturer" memberIds={memberIds} onAdded={(n, noun) => changed(`${n} ${noun} dimasukkan.`)} onError={fail} /></div>
      )}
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

export default function AdminClassDetailPage({ user, onLogout }) {
  const { classId } = useParams()
  const [cls, setCls] = useState(undefined) // undefined = memuat, null = tidak ada
  const { toasts, addToast, dismissToast } = useToasts()

  const reload = useCallback(() => {
    listClasses(true)
      .then((all) => setCls(all.find((c) => String(c.id) === classId) ?? null))
      .catch((err) => addToast('error', err.message))
  }, [classId, addToast])

  useEffect(() => {
    reload()
  }, [reload])

  return (
    <DashboardLayout user={user} onLogout={onLogout}>
      <div className="flex flex-col gap-3 w-full -my-2">
        <Link to="/admin/kelas" className="inline-flex items-center gap-1 text-xs font-semibold text-[#e6deff] hover:text-white w-fit">
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">arrow_back</span>
          Semua kelas
        </Link>
        {cls === undefined && <p className="text-sm text-[#e6deff]">Memuat kelas...</p>}
        {cls === null && <p className="bg-white rounded-2xl p-6 text-sm text-slate-600">Kelas tidak ditemukan.</p>}
        {cls && <ClassDetail key={cls.id} cls={cls} onChanged={reload} addToast={addToast} />}
      </div>
      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  )
}
