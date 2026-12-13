import { useCallback, useEffect, useRef, useState } from 'react'
import OneTimeLinkCard from '../../components/admin/OneTimeLinkCard'
import ResetRequestList from '../../components/admin/ResetRequestList'
import UserEditPanel from '../../components/admin/UserEditPanel'
import UserFormPanel from '../../components/admin/UserFormPanel'
import UserTable from '../../components/admin/UserTable'
import Button from '../../components/ui/Button'
import { useConfirm } from '../../hooks/useConfirm'
import { useToasts } from '../../hooks/useToasts'
import { deleteUser, dismissResetRequest, listUsers, resendActivation, resetPassword, restoreUser } from '../../services/admin'
import SearchInput from '../../components/ui/SearchInput'
import Select from '../../components/ui/Select'
import Pagination from '../../components/ui/Pagination'
import PageHeader from '../../components/ui/PageHeader'
import Panel from '../../components/ui/Panel'
import StatCards from '../../components/ui/StatCards'
import { useRequest } from '../../hooks/useRequest'
import { notifyResetRequestsChanged, useResetRequests } from '../../hooks/useResetRequests'


// Jumlah akun per kelompok diambil dari total hasil daftar pengguna (satu baris per permintaan).
const countUsers = (filter) => listUsers(`page=1&page_size=1&${filter}`).then((r) => r.total)
const loadUserCounts = () =>
  Promise.all([countUsers(''), countUsers('role=student'), countUsers('role=lecturer'), countUsers('status=menunggu')]).then(
    ([all, students, lecturers, waiting]) => ({ all, students, lecturers, waiting }),
  )
const SEARCH_DELAY_MS = 300
const HIGHLIGHT_MS = 3000

function Notice({ icon, title, children, action }) {
  return (
    <div className="ss-fade-in flex flex-col items-center text-center gap-2 px-6 py-14">
      <span className="w-14 h-14 rounded-full bg-brand-line text-ink flex items-center justify-center">
        <span className="material-symbols-outlined text-[30px]" aria-hidden="true">{icon}</span>
      </span>
      <h2 className="text-base font-bold text-ink">{title}</h2>
      <p className="text-sm text-slate-600 max-w-md">{children}</p>
      {action}
    </div>
  )
}

export default function AdminUsersPage({ user }) {
  const [searchText, setSearchText] = useState('')
  const [filters, setFilters] = useState({ q: '', role: '', status: '', page: 1 })
  const [pageSize, setPageSize] = useState(20)
  const [reloadCount, setReloadCount] = useState(0)
  const [result, setResult] = useState(null)
  const [isPanelOpen, setIsPanelOpen] = useState(false)
  const resetRequests = useResetRequests(true)
  const confirm = useConfirm()
  const [editing, setEditing] = useState(null)
  const [links, setLinks] = useState([])
  const { addToast } = useToasts()
  const [busyIds, setBusyIds] = useState([])
  const [highlightId, setHighlightId] = useState(null)
  const searchTimer = useRef(null)
  const addButtonRef = useRef(null)
  const openerRef = useRef(null)
  const nextId = useRef(0)

  const params = new URLSearchParams({ page: filters.page, page_size: pageSize })
  for (const key of ['q', 'role', 'status']) if (filters[key]) params.set(key, filters[key])
  if (!filters.status) params.set('status', 'semua') // tabel ini ikut menampilkan akun terhapus
  const query = params.toString()
  const requestKey = `${query}#${reloadCount}`

  // Hasil lama tetap tampil selama permintaan baru berjalan; jawaban yang sudah basi diabaikan.
  useEffect(() => {
    let isStale = false
    listUsers(query)
      .then((data) => {
        if (!isStale) setResult({ key: requestKey, query, data, error: '' })
      })
      .catch((err) => {
        if (!isStale) setResult((prev) => ({ ...prev, key: requestKey, error: err.message }))
      })
    return () => {
      isStale = true
    }
  }, [query, requestKey])

  useEffect(() => () => clearTimeout(searchTimer.current), [])

  useEffect(() => {
    if (highlightId === null) return undefined
    const timer = setTimeout(() => setHighlightId(null), HIGHLIGHT_MS)
    return () => clearTimeout(timer)
  }, [highlightId])

  const isLoading = result?.key !== requestKey
  const isPending = isLoading || searchText.trim() !== filters.q
  const data = result?.data
  const error = isLoading ? '' : result?.error
  const hasFilters = Boolean(filters.q || filters.role || filters.status)

  const reload = () => setReloadCount((count) => count + 1)

  // Angka ikut dimuat ulang setelah akun dibuat atau diatur ulang (reloadCount berubah).
  const loadCounts = useCallback(() => loadUserCounts(), [reloadCount]) // eslint-disable-line react-hooks/exhaustive-deps
  const counts = useRequest(loadCounts)
  const c = counts.data
  const stat = (id, title, icon, value, subtitle) => ({ id, title, icon, value, subtitle, source: counts })
  const stats = [
    stat('total', 'Total akun', 'group', c?.all, 'Semua peran'),
    stat('mahasiswa', 'Mahasiswa', 'school', c?.students, 'Akun mahasiswa'),
    stat('dosen', 'Dosen', 'psychology', c?.lecturers, 'Akun dosen'),
    stat('menunggu', 'Menunggu aktivasi', 'hourglass_top', c?.waiting, 'Belum membuat kata sandi'),
  ]
  const setFilter = (key, value) => setFilters((prev) => ({ ...prev, [key]: value, page: 1 }))

  const onSearch = (value) => {
    setSearchText(value)
    clearTimeout(searchTimer.current)
    searchTimer.current = setTimeout(() => setFilter('q', value.trim()), SEARCH_DELAY_MS)
  }

  const clearFilters = () => {
    clearTimeout(searchTimer.current)
    setSearchText('')
    setFilters({ q: '', role: '', status: '', page: 1 })
  }

  const addLink = (title, name, url, expiresAt, emailSent) => {
    const id = ++nextId.current
    setLinks((prev) => [{ id, title, name, url, expiresAt, emailSent }, ...prev])
  }

  const openPanel = (e) => {
    openerRef.current = e.currentTarget
    setIsPanelOpen(true)
  }

  const closePanel = () => {
    setIsPanelOpen(false)
    // Pemicu di keadaan kosong bisa sudah hilang; jatuh ke tombol utama.
    requestAnimationFrame(() => {
      const opener = openerRef.current
      ;(opener?.isConnected ? opener : addButtonRef.current)?.focus()
    })
  }

  const handleCreated = (res) => {
    closePanel()
    addLink('Tautan aktivasi', res.user.name, res.activation_url, res.expires_at, res.email_sent)
    addToast('success', `Akun ${res.user.name} dibuat.`)
    if (res.photoError) addToast('warning', `Akun sudah dibuat, tetapi foto belum terunggah. ${res.photoError} Foto bisa ditambahkan lewat menu Ubah akun.`)
    setHighlightId(res.user.id)
    setFilters((prev) => ({ ...prev, page: 1 })) // daftar terurut terbaru dulu
    reload()
  }

  const runRowAction = async (row, call, urlKey, title) => {
    setBusyIds((prev) => [...prev, row.id])
    try {
      const res = await call(row.id)
      addLink(title, row.name, res[urlKey], res.expires_at, res.email_sent)
      addToast('success', `${title} untuk ${row.name} dibuat.`)
    } catch (err) {
      addToast('error', err.message)
    } finally {
      setBusyIds((prev) => prev.filter((id) => id !== row.id))
      reload() // status bisa berubah, termasuk bila ditolak karena data sudah basi
      notifyResetRequestsChanged() // menerbitkan tautan reset menutup permintaan milik pengguna itu
    }
  }

  const issueForRequest = (r) => runRowAction({ id: r.user_id, name: r.name }, resetPassword, 'reset_url', 'Tautan reset kata sandi')

  const dismissRequest = async (r) => {
    setBusyIds((prev) => [...prev, r.user_id])
    try {
      await dismissResetRequest(r.id)
      addToast('success', `Permintaan ${r.name} ditolak.`)
    } catch (err) {
      addToast('error', err.message)
    } finally {
      setBusyIds((prev) => prev.filter((id) => id !== r.user_id))
      notifyResetRequestsChanged()
    }
  }

  // Cermin aturan backend; backend tetap yang menolak.
  const removeUser = async (row) => {
    const ok = await confirm({
      title: `Hapus akun ${row.name}?`,
      message: 'Akun tidak bisa masuk lagi dan hilang dari daftar. Riwayat sesi latihannya tetap tersimpan. NPM atau NIP akun ini tetap tercatat sehingga tidak bisa dipakai akun baru.',
      confirmLabel: 'Hapus akun',
      danger: true,
    })
    if (!ok) return
    setBusyIds((prev) => [...prev, row.id])
    try {
      await deleteUser(row.id)
      addToast('success', `Akun ${row.name} dihapus.`)
    } catch (err) {
      addToast('error', err.message)
    } finally {
      setBusyIds((prev) => prev.filter((id) => id !== row.id))
      reload()
      notifyResetRequestsChanged() // permintaan reset milik akun itu ikut hilang dari daftar
    }
  }

  const restore = async (row) => {
    setBusyIds((prev) => [...prev, row.id])
    try {
      await restoreUser(row.id)
      addToast('success', `Akun ${row.name} dipulihkan. Kata sandi lama tetap berlaku.`)
    } catch (err) {
      addToast('error', err.message)
    } finally {
      setBusyIds((prev) => prev.filter((id) => id !== row.id))
      reload()
    }
  }

  const actionsFor = (row) => {
    if (row.role === 'admin' || row.id === user?.id) return []
    if (row.status === 'dihapus') return [{ label: 'Pulihkan akun', icon: 'restore_from_trash', onSelect: () => restore(row) }]
    const edit = { label: 'Ubah akun', icon: 'edit', onSelect: () => setEditing(row) }
    const remove = { label: 'Hapus akun', icon: 'delete', danger: true, onSelect: () => removeUser(row) }
    if (row.status === 'aktif') {
      return [
        edit,
        {
          label: 'Reset kata sandi',
          icon: 'lock_reset',
          onSelect: () => runRowAction(row, resetPassword, 'reset_url', 'Tautan reset kata sandi'),
        },
        remove,
      ]
    }
    return [
      edit,
      {
        label: 'Kirim ulang tautan aktivasi',
        icon: 'forward_to_inbox',
        onSelect: () => runRowAction(row, resendActivation, 'activation_url', 'Tautan aktivasi'),
      },
      remove,
    ]
  }

  const retryButton = (
    <Button variant="secondary" icon="refresh" onClick={reload} className="min-h-10 mt-1">
      Coba lagi
    </Button>
  )

  let content
  if (!data && error) {
    content = (
      <Notice icon="cloud_off" title="Daftar belum bisa dimuat" action={retryButton}>
        {error}
      </Notice>
    )
  } else if (data && data.items.length === 0 && !isLoading) {
    if (filters.page > 1) {
      content = (
        <Notice
          icon="last_page"
          title="Halaman ini kosong"
          action={<Button className="min-h-10 mt-1" onClick={() => setFilters((prev) => ({ ...prev, page: 1 }))}>Ke halaman pertama</Button>}
        >
          Jumlah pengguna sudah berubah.
        </Notice>
      )
    } else if (hasFilters) {
      content = (
        <Notice
          icon="search_off"
          title="Tidak ada pengguna yang cocok"
          action={<Button className="min-h-10 mt-1" onClick={clearFilters}>Hapus pencarian dan filter</Button>}
        >
          Coba kata kunci lain atau longgarkan filternya.
        </Notice>
      )
    } else {
      content = (
        <Notice
          icon="group_add"
          title="Belum ada pengguna"
          action={<Button icon="add" className="min-h-10 mt-1" onClick={openPanel}>Tambah pengguna pertama</Button>}
        >
          Buat akun mahasiswa atau dosen, lalu bagikan tautan aktivasinya.
        </Notice>
      )
    }
  } else {
    // Kerangka hanya saat belum ada data sama sekali (atau data lama kosong dan sedang memuat ulang).
    const rows = data && data.items.length > 0 ? data.items : undefined
    content = <UserTable rows={rows} resultKey={result?.query} highlightId={highlightId} busyIds={busyIds} actionsFor={actionsFor} />
  }

  return (
    <>
      <div className="flex flex-col gap-3 w-full -my-2">
        <div data-tour="admin-pengguna-header">
          <PageHeader title="Pengguna">Kelola akun mahasiswa dan dosen.</PageHeader>
        </div>

        <div data-tour="admin-pengguna-statistik">
          <StatCards stats={stats} />
        </div>

        {links.map((link) => (
          <OneTimeLinkCard key={link.id} link={link} onDismiss={() => setLinks((prev) => prev.filter((item) => item.id !== link.id))} />
        ))}

        <ResetRequestList requests={resetRequests.items} busyIds={busyIds} onIssue={issueForRequest} onDismiss={dismissRequest} />

        <div data-tour="admin-pengguna-filter" role="search" className="flex flex-col md:flex-row gap-2">
            <SearchInput className="flex-1" value={searchText} onChange={onSearch} pending={isPending} placeholder="Cari nama, email, NPM, atau NIP" label="Cari pengguna" />
            <Select className="!h-11 !rounded-full" value={filters.role} onChange={(e) => setFilter('role', e.target.value)} aria-label="Filter menurut role">
              <option value="">Semua role</option>
              <option value="student">Mahasiswa</option>
              <option value="lecturer">Dosen</option>
              <option value="admin">Administrator</option>
            </Select>
            <Select className="!h-11 !rounded-full" value={filters.status} onChange={(e) => setFilter('status', e.target.value)} aria-label="Filter menurut status">
              <option value="">Semua status</option>
              <option value="aktif">Aktif</option>
              <option value="menunggu">Menunggu</option>
              <option value="kedaluwarsa">Kedaluwarsa</option>
              <option value="dihapus">Dihapus</option>
            </Select>
            <Button ref={addButtonRef} icon="add" onClick={openPanel} className="!h-11">
              Tambah
            </Button>
        </div>

        <Panel round="2xl" data-tour="admin-pengguna-tabel" className="overflow-hidden">
          <p aria-live="polite" className="sr-only">
            {isPending ? 'Memuat daftar pengguna' : data ? `${data.total} pengguna ditemukan` : ''}
          </p>

          {data && error && (
            <div role="alert" className="m-3 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-sm flex flex-wrap items-center justify-between gap-2">
              <span>{error} Yang tampil adalah hasil sebelumnya.</span>
              {retryButton}
            </div>
          )}

          {content}

          {data && data.total > 0 && (
            <nav aria-label="Paginasi" className="px-3 py-2 border-t border-slate-100 text-slate-600">
              <Pagination
                page={filters.page}
                pageSize={pageSize}
                total={data.total}
                noun="pengguna"
                disabled={isLoading}
                onPage={(page) => setFilters((prev) => ({ ...prev, page }))}
                onPageSize={(size) => {
                  setPageSize(size)
                  setFilters((prev) => ({ ...prev, page: 1 }))
                }}
              />
            </nav>
          )}
        </Panel>
      </div>

      {editing && (
        <UserEditPanel
          user={editing}
          onClose={() => setEditing(null)}
          onSaved={({ photoError }) => {
            setEditing(null)
            addToast('success', 'Perubahan akun disimpan.')
            if (photoError) addToast('warning', `Data tersimpan, tetapi foto belum berubah. ${photoError}`)
            reload()
          }}
        />
      )}

      {isPanelOpen && (
        <UserFormPanel
          onClose={closePanel}
          onCreated={handleCreated}
          onBulkDone={(count) => {
            if (count > 0) addToast('success', `${count} akun dibuat.`)
            setFilters((prev) => ({ ...prev, page: 1 }))
            reload()
          }}
        />
      )}
    </>
  )
}
