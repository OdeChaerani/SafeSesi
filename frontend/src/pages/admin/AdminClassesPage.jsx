import { useCallback, useEffect, useState } from 'react'
import Table from '../../components/ui/Table'
import { Link, useNavigate } from 'react-router-dom'
import ClassFormModal from '../../components/admin/ClassFormModal'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import { ErrorState } from '../../components/dashboard/SectionState'
import { useToasts } from '../../hooks/useToasts'
import { listClasses } from '../../services/admin'
import InfoCard from '../../components/ui/InfoCard'
import SearchInput from '../../components/ui/SearchInput'
import Select from '../../components/ui/Select'
import PageHeader from '../../components/ui/PageHeader'
import Panel from '../../components/ui/Panel'

export default function AdminClassesPage() {
  const navigate = useNavigate()
  const [search, setSearch] = useState('')
  const [status, setStatus] = useState('') // '' = semua, 'aktif', 'nonaktif'
  const [classes, setClasses] = useState(null)
  const [isModalOpen, setIsModalOpen] = useState(false)
  const [loadError, setLoadError] = useState(null)
  const { addToast } = useToasts()

  const reload = useCallback(() => {
    listClasses(true)
      .then((list) => { setClasses(list); setLoadError(null) })
      .catch((err) => setLoadError(err.message))
  }, [])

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
    <>
      <div className="flex flex-col gap-3 w-full -my-2">
        <div data-tour="admin-kelas-header">
          <PageHeader
            title="Kelas"
            action={
              <Button icon="add" onClick={() => setIsModalOpen(true)} className="min-h-10">
                Tambah kelas
              </Button>
            }
          >
            Pilih kelas untuk mengelola dosen dan mahasiswanya. Mahasiswa luar institusi (tanpa NPM) hanya memakai jalur mandiri.
          </PageHeader>
        </div>

        {classes?.length > 0 && (
          <div data-tour="admin-kelas-ringkasan" className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <InfoCard icon="school" label="Kelas aktif">{classes.filter((c) => c.active).length}</InfoCard>
            <InfoCard icon="block" tone="pink" label="Kelas nonaktif">{classes.filter((c) => !c.active).length}</InfoCard>
            <InfoCard icon="calendar_month" tone="cream" label="Tahun akademik">{new Set(classes.map((c) => c.academic_year)).size}</InfoCard>
          </div>
        )}

        <div data-tour="admin-kelas-filter" role="search" className="flex flex-col md:flex-row gap-2">
            <SearchInput className="flex-1" value={search} onChange={setSearch} placeholder="Cari nama kelas atau tahun akademik" label="Cari kelas" />
            <Select className="!h-11 !rounded-full" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter menurut status">
              <option value="">Semua status</option>
              <option value="aktif">Aktif</option>
              <option value="nonaktif">Nonaktif</option>
            </Select>
        </div>

        <Panel round="2xl" data-tour="admin-kelas-tabel" className="overflow-hidden">
          <p aria-live="polite" className="sr-only">{classes ? `${shown.length} kelas ditemukan` : ''}</p>
          {loadError ? (
            <div className="p-3"><ErrorState message={`Kelas belum bisa dimuat. ${loadError}`} onRetry={reload} /></div>
          ) : classes === null ? (
            <p className="p-6 text-sm text-slate-600">Memuat kelas...</p>
          ) : classes.length > 0 && shown.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
              <span className="material-symbols-outlined text-[40px] text-brand" aria-hidden="true">search_off</span>
              <h2 className="text-base font-bold text-ink">Tidak ada kelas yang cocok</h2>
              <p className="text-sm text-slate-600">Coba kata kunci lain atau ubah filter status.</p>
              <Button className="min-h-10 mt-1" onClick={() => { setSearch(''); setStatus('') }}>Hapus pencarian dan filter</Button>
            </div>
          ) : classes.length === 0 ? (
            <div className="flex flex-col items-center gap-2 px-6 py-14 text-center">
              <span className="material-symbols-outlined text-[40px] text-brand" aria-hidden="true">school</span>
              <h2 className="text-base font-bold text-ink">Belum ada kelas</h2>
              <p className="text-sm text-slate-600">Buat kelas pertama, lalu masukkan dosen dan mahasiswanya.</p>
              <Button icon="add" onClick={() => setIsModalOpen(true)} className="min-h-10 mt-1">Tambah kelas</Button>
            </div>
          ) : (
            <div className="overflow-auto">
              <Table caption="Daftar kelas" headers={['Kelas', 'Tahun akademik', 'Dosen', 'Mahasiswa', 'Status']} actions className="min-w-[560px]">
                {shown.map((c) => (
                  <tr key={c.id} onClick={() => navigate(`/admin/kelas/${c.id}`)} className="cursor-pointer hover:bg-slate-50">
                    <td className="px-4 py-3 font-semibold text-ink">
                      <Link to={`/admin/kelas/${c.id}`} onClick={(e) => e.stopPropagation()} className="hover:underline focus-visible:ring-2 focus-visible:ring-brand outline-none rounded">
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
                        className="inline-flex items-center gap-1 h-8 px-3 rounded-full bg-slate-100 hover:bg-slate-200 text-brand font-bold outline-none focus-visible:ring-2 focus-visible:ring-brand"
                      >
                        Lihat detail
                        <span className="material-symbols-outlined text-[16px]" aria-hidden="true">chevron_right</span>
                      </Link>
                    </td>
                  </tr>
                ))}
              </Table>
            </div>
          )}
        </Panel>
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
    </>
  )
}
