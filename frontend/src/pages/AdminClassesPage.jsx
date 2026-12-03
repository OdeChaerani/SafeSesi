import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import ClassFormModal from '../components/admin/ClassFormModal'
import DashboardLayout from '../components/layout/DashboardLayout'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import Toasts from '../components/ui/Toasts'
import { useToasts } from '../hooks/useToasts'
import { listClasses } from '../services/admin'

const controlClass =
  'h-9 px-3 bg-slate-50 text-[#1e1a34] text-xs rounded-xl border border-slate-300 outline-none transition focus:bg-white focus:border-[#352f55] focus:ring-2 focus:ring-[#352f55]/40'

export default function AdminClassesPage({ user, onLogout }) {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('') // '' = semua, 'aktif', 'nonaktif'
  const [classes, setClasses] = useState(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const { toasts, addToast, dismissToast } = useToasts()

  const reload = useCallback(() => {
    listClasses(true).then(setClasses).catch((err) => addToast('error', err.message))
  }, [addToast])

  useEffect(() => {
    reload()
  }, [reload])

  const needle = search.trim().toLowerCase()
  const shown = (classes ?? []).filter(
    (c) =>
      (!status || c.active === (status === 'aktif')) &&
      (!needle || `${c.name} ${c.academic_year}`.toLowerCase().includes(needle)),
  )

  return (
    <DashboardLayout user={user} onLogout={onLogout}>
      <div className="flex flex-col gap-3 w-full -my-2">
        <div className="flex flex-wrap items-end justify-between gap-3 text-white">
          <div>
            <h1 className="text-xl font-bold font-display">Kelas</h1>
            <p className="text-xs text-[#e6deff]">Pilih kelas untuk mengelola dosen dan mahasiswanya. Mahasiswa luar institusi (tanpa NPM) hanya memakai jalur mandiri.</p>
          </div>
          <Button icon="add" onClick={() => setIsModalOpen(true)} className="min-h-10 focus-visible:!ring-white focus-visible:!ring-offset-[#352f55]">
            Tambah kelas
          </Button>
        </div>

        <div className="bg-white rounded-2xl shadow-xs border border-slate-100">
          <div role="search" className="flex flex-col md:flex-row gap-2 p-3 border-b border-slate-100">
            <div className="relative flex-1">
              <span className="material-symbols-outlined absolute left-3 top-2 text-[20px] text-slate-500" aria-hidden="true">search</span>
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                maxLength={100}
                placeholder="Cari nama kelas atau tahun akademik"
                aria-label="Cari kelas"
                className={`${controlClass} w-full !pl-10`}
              />
            </div>
            <select value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter menurut status" className={controlClass}>
              <option value="">Semua status</option>
              <option value="aktif">Aktif</option>
              <option value="nonaktif">Nonaktif</option>
            </select>
          </div>
          <p aria-live="polite" className="sr-only">{classes ? `${shown.length} kelas ditemukan` : ''}</p>
          {classes === null ? (
            <p className="p-6 text-sm text-slate-600">Memuat kelas...</p>
          ) : classes.length > 0 && shown.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
              <span className="material-symbols-outlined text-[40px] text-[#352f55]" aria-hidden="true">search_off</span>
              <h2 className="text-base font-bold text-[#1e1a34]">Tidak ada kelas yang cocok</h2>
              <p className="text-sm text-slate-600">Coba kata kunci lain atau ubah filter status.</p>
              <Button className="min-h-10 mt-1" onClick={() => { setSearch(''); setStatus('') }}>Hapus pencarian dan filter</Button>
            </div>
          ) : classes.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
              <span className="material-symbols-outlined text-[40px] text-[#352f55]" aria-hidden="true">school</span>
              <h2 className="text-base font-bold text-[#1e1a34]">Belum ada kelas</h2>
              <p className="text-sm text-slate-600">Buat kelas pertama, lalu masukkan dosen dan mahasiswanya.</p>
              <Button icon="add" onClick={() => setIsModalOpen(true)} className="min-h-10 mt-1">Tambah kelas</Button>
            </div>
          ) : (
            <div className="overflow-auto rounded-b-2xl">
              <table className="w-full min-w-[560px] text-left text-xs">
                <caption className="sr-only">Daftar kelas</caption>
                <thead>
                  <tr className="bg-[#ede9fe] text-[#352f55]">
                    {['Kelas', 'Tahun akademik', 'Dosen', 'Mahasiswa', 'Status'].map((h) => (
                      <th key={h} scope="col" className="px-4 h-9 font-bold">{h}</th>
                    ))}
                    <th scope="col" className="px-4 h-9 font-bold text-right"><span className="sr-only">Aksi</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {shown.map((c) => (
                    <tr key={c.id} onClick={() => navigate(`/admin/kelas/${c.id}`)} className="cursor-pointer hover:bg-slate-50">
                      <td className="px-4 py-3 font-semibold text-[#1e1a34]">
                        <Link to={`/admin/kelas/${c.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline focus-visible:ring-2 focus-visible:ring-[#352f55] outline-none rounded">
                          {c.name}
                        </Link>
                      </td>
                      <td className="px-4 py-3 text-slate-700">{c.academic_year}</td>
                      <td className="px-4 py-3 text-slate-700">{c.lecturer_count}</td>
                      <td className="px-4 py-3 text-slate-700">{c.student_count}</td>
                      <td className="px-4 py-3">
                        <Badge variant={c.active ? 'success' : 'warning'}>{c.active ? 'Aktif' : 'Nonaktif'}</Badge>
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Link
                          to={`/admin/kelas/${c.id}`}
                          onClick={(e) => e.stopPropagation()}
                          aria-label={`Lihat detail kelas ${c.name}`}
                          className="inline-flex items-center gap-1 h-8 px-3 rounded-lg bg-slate-100 hover:bg-slate-200 text-[#352f55] font-bold outline-none focus-visible:ring-2 focus-visible:ring-[#352f55]"
                        >
                          Lihat detail
                          <span className="material-symbols-outlined text-[16px]" aria-hidden="true">chevron_right</span>
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>

      {isModalOpen && (
        <ClassFormModal
          onClose={() => setIsModalOpen(false)}
          onSaved={(c) => {
            setIsModalOpen(false)
            addToast('success', `Kelas ${c.name} dibuat.`)
            navigate(`/admin/kelas/${c.id}`)
          }}
        />
      )}
      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </DashboardLayout>
  )
}
