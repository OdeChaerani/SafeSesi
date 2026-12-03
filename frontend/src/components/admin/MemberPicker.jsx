import { useEffect, useState } from 'react'
import { addClassMembers, listUsers, lookupNpm } from '../../services/admin'
import Badge from '../ui/Badge'
import Button from '../ui/Button'

const inputClass =
  'h-9 px-3 bg-slate-50 text-[#1e1a34] text-xs rounded-xl border border-slate-300 outline-none transition focus:bg-white focus:border-[#352f55] focus:ring-2 focus:ring-[#352f55]/40'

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
      <label className="text-xs font-bold text-[#1e1a34]" htmlFor="npm-list">Daftar NPM</label>
      <textarea
        id="npm-list"
        value={text}
        onChange={(e) => {
          setText(e.target.value)
          setPreview(null)
        }}
        rows={3}
        placeholder="Tempel daftar NPM, dipisah baris, spasi, atau koma"
        className={`${inputClass} h-auto py-2 resize-y`}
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

const PICKER_PAGE_SIZE = 20

/** Daftar semua mahasiswa atau dosen dengan kotak centang. Pilihan bertahan antar halaman dan pencarian. */
export default function MemberPicker({ classId, role, memberIds, onAdded, onError }) {
  const isStudent = role === 'student'
  const noun = isStudent ? 'mahasiswa' : 'dosen'
  const [searchText, setSearchText] = useState('')
  const [filters, setFilters] = useState({ q: '', page: 1 })
  const [result, setResult] = useState(null)
  const [selected, setSelected] = useState(() => new Map())
  const [busy, setBusy] = useState(false)

  const params = new URLSearchParams({ role, page: filters.page, page_size: PICKER_PAGE_SIZE })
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
  const totalPages = Math.max(1, Math.ceil(total / PICKER_PAGE_SIZE))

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
        <div className="relative">
          <span className="material-symbols-outlined absolute left-3 top-2 text-[20px] text-slate-500" aria-hidden="true">search</span>
          <input
            type="search"
            value={searchText}
            onChange={(e) => setSearchText(e.target.value)}
            maxLength={100}
            placeholder={isStudent ? 'Cari nama, email, atau NPM' : 'Cari nama, email, atau NIP'}
            aria-label={`Cari ${noun}`}
            className={`${inputClass} w-full !pl-10`}
          />
        </div>
        {isStudent && (
          <details className="rounded-xl border border-slate-200 bg-slate-50/60">
            <summary className="cursor-pointer select-none px-3 py-2 text-xs font-semibold text-[#352f55]">Tempel daftar NPM sebagai gantinya</summary>
            <NpmImport classId={classId} onAdded={(n) => onAdded(n, noun)} onError={onError} />
          </details>
        )}
      </div>

      <p aria-live="polite" className="px-3 pb-2 text-[11px] font-semibold text-slate-600">
        {loading ? 'Memuat...' : `${total} ${noun}`}{selected.size > 0 && ` · ${selected.size} dipilih`}
      </p>

      <div className="overflow-auto max-h-[24rem] border-y border-slate-100" tabIndex={0} role="region" aria-label={`Tabel ${noun}`}>
        <table className="w-full min-w-[640px] text-left text-xs" aria-busy={loading}>
          <caption className="sr-only">Daftar {noun} yang bisa dimasukkan ke kelas</caption>
          <thead>
            <tr>
              <th scope="col" className="sticky top-0 z-10 bg-[#ede9fe] text-[#352f55] w-10 px-3 h-9">
                <input type="checkbox" checked={allPicked} disabled={pickable.length === 0} onChange={togglePage} aria-label={`Pilih semua ${noun} di halaman ini`} />
              </th>
              {['Nama', isStudent ? 'NPM' : 'NIP', 'Email', 'Keterangan'].map((h) => (
                <th key={h} scope="col" className="sticky top-0 z-10 bg-[#ede9fe] text-[#352f55] px-3 h-9 font-bold">{h}</th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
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
                  <td className="px-3 py-2 font-semibold text-[#1e1a34]">{u.name}</td>
                  <td className="px-3 py-2 text-slate-700">{(isStudent ? u.npm : u.nip) || '-'}</td>
                  <td className="px-3 py-2 text-slate-700">{u.email}</td>
                  <td className="px-3 py-2">
                    {reason ? <Badge variant="neutral" title={reason}>{reason.split(',')[0]}</Badge> : <span className="text-slate-500">{u.asal_institusi || ''}</span>}
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 p-3 border-t border-slate-100">
        <div className="flex items-center gap-1">
          <Button variant="outline" size="sm" icon="chevron_left" aria-label="Halaman sebelumnya" className="w-8 h-8 !px-0" disabled={filters.page <= 1 || loading} onClick={() => setFilters((p) => ({ ...p, page: p.page - 1 }))} />
          <span className="text-[11px] text-slate-600 px-1">Halaman {filters.page} dari {totalPages}</span>
          <Button variant="outline" size="sm" icon="chevron_right" aria-label="Halaman berikutnya" className="w-8 h-8 !px-0" disabled={filters.page >= totalPages || loading} onClick={() => setFilters((p) => ({ ...p, page: p.page + 1 }))} />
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
