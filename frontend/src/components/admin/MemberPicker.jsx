import { useEffect, useState } from 'react'
import { addClassMembers, listUsers, lookupNpm } from '../../services/admin'
import { formatNip } from '../../utils/format'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import Pagination from '../ui/Pagination'
import SearchInput from '../ui/SearchInput'
import Table from '../ui/Table'
import Textarea from '../ui/Textarea'
import Tooltip from '../ui/Tooltip'

function NpmImport({ classId, onAdded, onError }) {
  const [text, setText] = useState('')
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState(false)

  const check = async () => {
    const npms = text.split(/[\s,;]+/).filter(Boolean)
    if (npms.length === 0) return
    setBusy(true)
    try {
      setPreview(await lookupNpm(classId, npms))
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const confirm = async () => {
    const ids = preview.found.filter((r) => !r.already_member).map((r) => r.user_id)
    setBusy(true)
    try {
      const res = await addClassMembers(classId, ids)
      setText('')
      setPreview(null)
      onAdded(res.added.length)
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const addable = preview ? preview.found.filter((r) => !r.already_member) : []

  return (
    <div className="p-3 border-t border-slate-200 flex flex-col gap-2">
      <label className="text-xs font-bold text-ink" htmlFor="npm-list">Daftar NPM</label>
      <Textarea
        id="npm-list"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setPreview(null)
        }}
        rows={3}
        placeholder="Tempel daftar NPM, dipisah baris, spasi, atau koma"
        className="resize-y"
      />
      <div>
        <Button variant="outline" size="sm" icon="fact_check" loading={busy} disabled={!text.trim()} onClick={check} className="min-h-9">
          Periksa
        </Button>
      </div>
      {preview && (
        <div className="text-xs flex flex-col gap-2 rounded-xl bg-slate-50 p-3" aria-live="polite">
          <p><strong>{addable.length}</strong> mahasiswa siap dimasukkan.</p>
          {preview.found.some((r) => r.already_member) && (
            <p className="text-slate-600">Sudah anggota (dilewati): {preview.found.filter((r) => r.already_member).map((r) => r.npm).join(', ')}</p>
          )}
          {preview.not_found.length > 0 && (
            <p className="text-rose-700">NPM tidak ditemukan: {preview.not_found.join(', ')}</p>
          )}
          {addable.length > 0 && (
            <ul className="text-slate-700">
              {addable.map((r) => <li key={r.user_id}>{r.npm} · {r.name}</li>)}
            </ul>
          )}
          <div>
            <Button size="sm" icon="group_add" loading={busy} disabled={addable.length === 0} onClick={confirm} className="min-h-9">
              Masukkan {addable.length} mahasiswa
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

/** Daftar semua mahasiswa atau dosen dengan kotak centang. Pilihan bertahan antar halaman dan pencarian. */
export default function MemberPicker({ classId, role, memberIds, onAdded, onError }) {
  const isStudent = role === 'student'
  const noun = isStudent ? 'mahasiswa' : 'dosen'
  const [searchText, setSearchText] = useState('')
  const [filters, setFilters] = useState({ q: '', page: 1 })
  const [result, setResult] = useState(null)
  const [selected, setSelected] = useState(() => new Map())
  const [busy, setBusy] = useState(false)
  const [pageSize, setPageSize] = useState(20)

  const params = new URLSearchParams({ role, page: filters.page, page_size: pageSize })
  if (filters.q) params.set('q', filters.q)
  const query = params.toString()

  useEffect(() => {
    const timer = setTimeout(() => {
      const q = searchText.trim()
      setFilters((prev) => (prev.q === q ? prev : { q, page: 1 }))
    }, 300)
    return () => clearTimeout(timer)
  }, [searchText])

  useEffect(() => {
    let stale = false
    listUsers(query)
      .then((data) => !stale && setResult({ key: query, data }))
      .catch((err) => {
        if (stale) return
        setResult({ key: query, data: null })
        onError(err.message)
      })
    return () => {
      stale = true
    }
  }, [query, onError])

  const loading = result?.key !== query
  const rows = result?.data?.items ?? []
  const total = result?.data?.total ?? 0

  // Mahasiswa luar institusi (tanpa NPM) tidak boleh masuk kelas; backend yang menolak, di sini hanya dicerminkan.
  const blockedReason = (u) => {
    if (memberIds.has(u.id)) return 'Sudah anggota'
    if (isStudent && !u.npm) return 'Luar institusi (tanpa NPM), hanya jalur mandiri'
    return null
  }
  const pickable = rows.filter((u) => !blockedReason(u))
  const allPicked = pickable.length > 0 && pickable.every((u) => selected.has(u.id))

  const toggle = (u) =>
    setSelected((prev) => {
      const next = new Map(prev)
      if (next.has(u.id)) next.delete(u.id)
      else next.set(u.id, u.name)
      return next
    })

  const togglePage = () =>
    setSelected((prev) => {
      const next = new Map(prev)
      for (const u of pickable) {
        if (allPicked) next.delete(u.id)
        else next.set(u.id, u.name)
      }
      return next
    })

  const submit = async () => {
    setBusy(true)
    try {
      const res = await addClassMembers(classId, [...selected.keys()])
      if (res.rejected.length > 0) onError(`${res.rejected.length} akun ditolak: ${res.rejected[0].reason}`)
      setSelected(new Map())
      onAdded(res.added.length, noun)
    } catch (err) {
      onError(err.message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="flex flex-col">
      <div className="p-3 flex flex-col gap-2">
        <SearchInput value={searchText} onChange={setSearchText} placeholder={isStudent ? 'Cari nama, email, atau NPM' : 'Cari nama, email, atau NIP'} label={`Cari ${noun}`} />
        {isStudent && (
          <details data-tour="admin-npm-kotak" className="rounded-xl border border-slate-200 bg-slate-50/60">
            <summary data-tour="admin-npm-buka" className="cursor-pointer px-3 py-2 text-xs font-semibold text-brand">Tempel daftar NPM sebagai gantinya</summary>
            <NpmImport classId={classId} onAdded={(n) => onAdded(n, noun)} onError={onError} />
          </details>
        )}
      </div>

      <p aria-live="polite" className="px-3 pb-2 text-[11px] font-semibold text-slate-600">
        {loading ? 'Memuat...' : `${total} ${noun}`}{selected.size > 0 && ` · ${selected.size} dipilih`}
      </p>

      <div className="overflow-auto max-h-[24rem] border-y border-slate-100" tabIndex={0} role="region" aria-label={`Tabel ${noun}`}>
        <Table
          caption={`Daftar ${noun} yang bisa dimasukkan ke kelas`}
          headers={[
            <input type="checkbox" checked={allPicked} disabled={pickable.length === 0} onChange={togglePage} aria-label={`Pilih semua ${noun} di halaman ini`} />,
            'Nama', isStudent ? 'NPM' : 'NIP', 'Email', 'Keterangan',
          ]}
          cell="px-3"
          sticky
          className="min-w-[640px]"
          aria-busy={loading}
        >
            {rows.length === 0 && !loading && (
              <tr><td colSpan={5} className="px-3 py-8 text-center text-slate-600">{filters.q ? `Tidak ada ${noun} yang cocok.` : `Belum ada akun ${noun}.`}</td></tr>
            )}
            {rows.map((u) => {
              const reason = blockedReason(u)
              return (
                <tr key={u.id} className={reason ? 'opacity-60' : 'hover:bg-slate-50'}>
                  <td className="px-3 py-2">
                    <input type="checkbox" disabled={Boolean(reason)} checked={selected.has(u.id)} onChange={() => toggle(u)} aria-label={`Pilih ${u.name}`} />
                  </td>
                  <td className="px-3 py-2 font-semibold text-ink">{u.name}</td>
                  <td className="px-3 py-2 text-slate-700 whitespace-nowrap">{(isStudent ? u.npm : formatNip(u.nip)) || '-'}</td>
                  <td className="px-3 py-2 text-slate-700">{u.email}</td>
                  <td className="px-3 py-2">
                    {reason ? <Tooltip text={reason} align="right"><Badge variant="neutral">{reason.split(',')[0]}</Badge></Tooltip> : <span className="text-slate-500">{u.asal_institusi || ''}</span>}
                  </td>
                </tr>
              )
            })}
        </Table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 p-3 border-t border-slate-100">
        <div className="text-slate-600">
          <Pagination
            page={filters.page}
            pageSize={pageSize}
            total={total}
            noun={noun}
            disabled={loading}
            onPage={(page) => setFilters((p) => ({ ...p, page }))}
            onPageSize={(size) => {
              setPageSize(size)
              setFilters((p) => ({ ...p, page: 1 }))
            }}
          />
        </div>
        <div className="flex items-center gap-2">
          {selected.size > 0 && (
            <Button variant="ghost" size="sm" onClick={() => setSelected(new Map())} className="min-h-9">Kosongkan</Button>
          )}
          <Button icon="group_add" loading={busy} disabled={selected.size === 0} onClick={submit} className="min-h-9">
            Masukkan ke kelas
          </Button>
        </div>
      </div>
    </div>
  )
}
