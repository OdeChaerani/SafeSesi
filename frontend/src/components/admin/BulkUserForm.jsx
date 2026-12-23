import { useEffect, useMemo, useRef, useState } from 'react'
import { createUsersBulk, uploadUserPhoto } from '../../services/admin'
import { useTakenAccounts } from '../../hooks/useTakenAccounts'
import { getRoleLabel } from '../../services/auth'
import { BULK_LIMIT, linksToCsv, matchPhotos, parseBulkUsers, toPayload } from '../../utils/bulkUsers'
import { formatDateTime, formatNip } from '../../utils/format'
import { squarePhoto } from '../../utils/photo'
import Avatar from '../ui/Avatar'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import Table from '../ui/Table'
import Textarea from '../ui/Textarea'
import { xlsxToText } from '../../utils/xlsx'
import Tooltip from '../ui/Tooltip'

const EXAMPLE_HEADERS = ['Nama', 'Email', 'Peran', 'NPM atau NIP', 'Asal institusi']
const EXAMPLE_ROWS = [
  ['Ani Lestari', 'ani@kampus.ac.id', 'mahasiswa', '220100100001', ''],
  ['Budi Santoso', 'budi@kampus.ac.id', 'dosen', '198001012005011001', ''],
  ['Citra Dewi', 'citra@kampus-lain.ac.id', 'mahasiswa', '', 'Universitas Lain'],
]
const EXAMPLE = EXAMPLE_HEADERS.join('\t') + '\n' + EXAMPLE_ROWS.map((r) => r.join('\t')).join('\n')

const BOM = String.fromCharCode(0xfeff) // agar Excel membaca UTF-8

function download(name, content) {
  const url = URL.createObjectURL(new Blob([BOM, content], { type: 'text/csv;charset=utf-8' }))
  const link = Object.assign(document.createElement('a'), { href: url, download: name })
  link.click()
  URL.revokeObjectURL(url)
}

/** Ringkasan pengiriman email; email_sent null = email tidak diaktifkan di server. */
function emailNote(created) {
  if (created[0].email_sent == null) return 'Sampaikan tautan ke tiap pengguna.'
  const failed = created.filter((c) => !c.email_sent).length
  return failed ? `${failed} email gagal terkirim, sampaikan tautannya langsung.` : 'Semua email sudah dikirim.'
}

/**
 * Isi panel "Tambah pengguna" untuk banyak akun sekaligus, dari teks tempelan atau berkas CSV. Langkah: isi, periksa
 * pratinjau, buat, lalu simpan CSV tautan aktivasi (tautan hanya tampil sekali, sama seperti akun tunggal).
 * onGuard(null | { title, message }): peringatan yang perlu dikonfirmasi induk sebelum panel ditutup.
 */
export default function BulkUserForm({ onClose, onDone, onGuard }) {
  const fileRef = useRef(null)
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null) // { created, failed, rows }
  const [saved, setSaved] = useState(false)
  const [photos, setPhotos] = useState({}) // email huruf kecil -> { blob, url }
  const [photoNote, setPhotoNote] = useState('')
  const photosRef = useRef(null)
  const urls = useRef([])

  useEffect(() => () => urls.current.forEach((url) => URL.revokeObjectURL(url)), [])

  const parsed = useMemo(() => parseBulkUsers(text), [text])
  const candidates = parsed.filter((r) => r.problems.length === 0)
  const tooMany = parsed.length > BULK_LIMIT

  // Tanyakan ke server mana yang sudah terdaftar, sebelum tombol buat ditekan.
  const { checking, taken } = useTakenAccounts(tooMany ? [] : candidates.map(toPayload))
  const takenByLine = {}
  for (const t of taken) (takenByLine[candidates[t.row - 1].line] ??= []).push(t.detail)
  const rows = parsed.map((r) => (takenByLine[r.line] ? { ...r, problems: takenByLine[r.line] } : r))
  const valid = rows.filter((r) => r.problems.length === 0)

  const readFile = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    try {
      setText(/\.xlsx$/i.test(file.name) ? await xlsxToText(file) : await file.text())
    } catch (err) {
      setError(err.message)
    }
  }

  const addPhotos = async (pairs, unmatched = []) => {
    const added = {}
    const unreadable = []
    for (const [email, file] of pairs) {
      try {
        const blob = await squarePhoto(file)
        const url = URL.createObjectURL(blob)
        urls.current.push(url)
        added[email] = { blob, url }
      } catch {
        unreadable.push(file.name)
      }
    }
    setPhotos((prev) => ({ ...prev, ...added }))
    setPhotoNote([
      unmatched.length && `Tidak cocok dengan baris mana pun: ${unmatched.join(', ')}.`,
      unreadable.length && `Tidak bisa dibaca sebagai gambar: ${unreadable.join(', ')}.`,
    ].filter(Boolean).join(' '))
  }

  const pickMany = (e) => {
    const { matched, unmatched } = matchPhotos(valid, [...e.target.files])
    e.target.value = ''
    addPhotos(matched, unmatched)
  }

  const pickOne = (row) => (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (file) addPhotos([[row.email.toLowerCase(), file]])
  }

  const downloadTemplate = () =>
    Object.assign(document.createElement('a'), { href: `${import.meta.env.BASE_URL}contoh-akun.xlsx`, download: 'contoh-akun.xlsx' }).click()

  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      const res = await createUsersBulk(valid.map(toPayload))
      // Akun sudah jadi; foto yang gagal diunggah hanya dilaporkan, bisa diisi lagi lewat Ubah akun.
      const photoFailed = []
      for (const { row, user } of res.created) {
        const photo = photos[valid[row - 1].email.toLowerCase()]
        if (!photo) continue
        try {
          await uploadUserPhoto(user.id, photo.blob)
        } catch (err) {
          photoFailed.push(`${user.name}: ${err.message}`)
        }
      }
      setResult({ ...res, rows: valid, photoFailed })
      onDone(res.created.length)
    } catch (err) {
      setError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const linkRows = () => result.created.map((c) => ({ name: c.user.name, email: c.user.email, role: getRoleLabel(c.user.role), url: c.activation_url, expiresAt: c.expires_at }))
  const saveCsv = () => {
    download('tautan-aktivasi.csv', linksToCsv(linkRows()))
    setSaved(true)
  }

  let guard = null
  if (result?.created.length && !saved) guard = { title: 'Tutup tanpa menyimpan tautan?', message: 'Tautan aktivasi tidak bisa ditampilkan lagi setelah ini.' }
  else if (!result && text.trim()) guard = { title: 'Tutup formulir?', message: 'Isian belum disimpan dan akan hilang.' }
  const guardTitle = guard?.title
  useEffect(() => {
    onGuard(guardTitle ? { title: guardTitle, message: guard.message } : null)
  }, [guardTitle]) // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <>
      <div data-tour="admin-user-bulk" className="relative flex-1 min-h-0 overflow-y-auto px-5 py-3 flex flex-col gap-3">
        {result ? (<>
          <p role="status" className="text-sm text-ink">
            <strong>{result.created.length}</strong> akun dibuat{result.failed.length > 0 && <>, <strong>{result.failed.length}</strong> gagal</>}.
          </p>
          {result.created.length > 0 && (
            <div className="rounded-xl border-2 border-accent bg-amber-50 p-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-amber-900 min-w-0">
                {emailNote(result.created)} Tautan aktivasi hanya tampil sekali, jadi simpan sekarang. Berlaku sampai {formatDateTime(result.created[0].expires_at)}.
              </p>
              <Button icon="download" onClick={saveCsv}>Simpan CSV tautan</Button>
            </div>
          )}
          {result.photoFailed.length > 0 && (
            <div role="alert" className="text-xs text-rose-700">
              <p className="font-semibold">Foto gagal diunggah. Isi lagi lewat Ubah akun:</p>
              <ul className="list-disc pl-4">{result.photoFailed.map((line) => <li key={line}>{line}</li>)}</ul>
            </div>
          )}
          {result.failed.length > 0 && (
            <div className="shrink-0 overflow-auto rounded-xl border border-slate-200 max-h-60">
              <Table caption="Baris yang gagal dibuat" headers={['Baris', 'Nama', 'Alasan']} className="min-w-[420px]" sticky>
                {result.failed.map((f) => {
                  const source = result.rows[f.row - 1]
                  return (
                    <tr key={f.row}>
                      <td className="px-4 py-2.5 text-slate-700">{source?.line ?? f.row}</td>
                      <td className="px-4 py-2.5 font-semibold text-ink">{source?.name}</td>
                      <td className="px-4 py-2.5 text-rose-700">{f.detail}</td>
                    </tr>
                  )
                })}
              </Table>
            </div>
          )}
        </>) : (<>
          <div>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <label htmlFor="bulk-text" className="text-xs font-semibold text-ink">Daftar akun</label>
              <input ref={fileRef} type="file" accept=".xlsx,.csv,.txt,text/csv,text/plain" onChange={readFile} className="sr-only" tabIndex={-1} aria-label="Pilih berkas Excel atau CSV" />
              <div className="flex gap-2">
                <Button variant="ghost" size="sm" icon="download" onClick={downloadTemplate}>Unduh contoh Excel</Button>
                <Button variant="outline" size="sm" icon="upload_file" onClick={() => fileRef.current.click()}>Unggah Excel/CSV</Button>
              </div>
            </div>
            <Textarea id="bulk-text" rows={6} value={text} onChange={(e) => setText(e.target.value)} placeholder={EXAMPLE} className="w-full font-mono text-xs" />
            <p className="mt-1 text-[11px] text-slate-600">Satu akun per baris. Tempel dari Excel, atau unggah berkas Excel (.xlsx) atau CSV dengan susunan kolom seperti contoh ini:</p>
            <div className="mt-2 overflow-auto rounded-xl border border-slate-200">
              <Table caption="Contoh susunan kolom daftar akun" headers={EXAMPLE_HEADERS} className="min-w-[520px]">
                {EXAMPLE_ROWS.map((row) => (
                  <tr key={row[1]}>
                    {row.map((cell, i) => <td key={i} className="px-4 py-2 text-slate-700">{cell || '-'}</td>)}
                  </tr>
                ))}
              </Table>
            </div>
            <p className="mt-1 text-[11px] text-slate-600">Kolom asal institusi diisi hanya untuk mahasiswa kampus lain (NPM dikosongkan).</p>
          </div>

          {rows.length > 0 && (
            <>
              <p aria-live="polite" className="text-xs text-slate-700">
                {rows.length} baris: <strong className="text-emerald-700">{valid.length} siap</strong>
                {rows.length - valid.length > 0 && <>, <strong className="text-rose-700">{rows.length - valid.length} perlu diperbaiki</strong></>}.
                {tooMany && <span className="text-rose-700"> Maksimal {BULK_LIMIT} baris.</span>}
              </p>
              {valid.length > 0 && (
                <section className="rounded-xl border border-dashed border-slate-300 p-3 flex flex-col gap-2 text-xs text-slate-700">
                  <h3 className="font-semibold text-ink">Foto profil (opsional)</h3>
                  <p className="break-all">Klik foto di tabel, atau pilih sekaligus dengan nama berkas NPM/NIP, misalnya <code className="font-semibold text-ink">{(valid[0].npm || valid[0].nip).replace(/\s/g, '') || valid[0].email}.jpg</code></p>
                  <input ref={photosRef} type="file" accept="image/*" multiple onChange={pickMany} className="sr-only" tabIndex={-1} aria-label="Pilih foto untuk banyak akun" />
                  <div className="flex flex-wrap items-center gap-3">
                    <Button variant="outline" size="sm" icon="add_photo_alternate" disabled={busy} onClick={() => photosRef.current.click()}>Pilih foto</Button>
                    <span aria-live="polite">{valid.filter((r) => photos[r.email.toLowerCase()]).length} dari {valid.length} foto terisi</span>
                  </div>
                  {photoNote && <p role="alert" className="font-semibold text-rose-700 break-all">{photoNote}</p>}
                </section>
              )}
              <div className="shrink-0 overflow-auto rounded-xl border border-slate-200 max-h-64">
                <Table caption="Pratinjau akun yang akan dibuat" headers={['Baris', 'Foto', 'Nama', 'Email', 'Peran', 'NPM/NIP', 'Status']} className="min-w-[640px]" sticky>
                  {rows.map((r) => (
                    <tr key={r.line}>
                      <td className="px-4 py-2 text-slate-700">{r.line}</td>
                      <td className="px-4 py-2">
                        {r.problems.length === 0 && (
                          <Tooltip text="Pilih foto" decorative focusable={false}><label className="relative inline-block cursor-pointer rounded-full focus-within:ring-2 focus-within:ring-brand">
                            <input type="file" accept="image/*" onChange={pickOne(r)} disabled={busy} className="sr-only" aria-label={`Pilih foto ${r.name}`} />
                            <Avatar name={r.name} src={photos[r.email.toLowerCase()]?.url} className="w-9 h-9 text-xs" />
                            <span aria-hidden="true" className="material-symbols-outlined absolute -bottom-1 -right-1 !text-[12px] w-4.5 h-4.5 p-[3px] rounded-full bg-brand text-white ring-2 ring-white">edit</span>
                          </label></Tooltip>
                        )}
                      </td>
                      <td className="px-4 py-2 font-semibold text-ink">{r.name}</td>
                      <td className="px-4 py-2 text-slate-700 break-all">{r.email}</td>
                      <td className="px-4 py-2 text-slate-700">{r.role ? getRoleLabel(r.role) : r.roleWord}</td>
                      <td className="px-4 py-2 text-slate-700 whitespace-nowrap">{r.npm || formatNip(r.nip) || r.asal_institusi || '-'}</td>
                      <td className="px-4 py-2">
                        {r.problems.length === 0 ? <Badge variant="success" icon="check">Siap</Badge> : <span className="text-rose-700">{r.problems.join(' ')}</span>}
                      </td>
                    </tr>
                  ))}
                </Table>
              </div>
            </>
          )}

          {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
        </>)}
      </div>

      <footer className="flex justify-end gap-2 px-5 py-3 border-t border-slate-200">
        {result ? (
          <Button onClick={onClose} className="w-full min-h-10">Selesai</Button>
        ) : (
          <>
            <Button icon="group_add" loading={busy || checking} disabled={busy || checking || valid.length === 0 || tooMany} onClick={submit} className="w-full min-h-10">
              {checking ? 'Memeriksa...' : `Buat ${valid.length || ''} akun`}
            </Button>
          </>
        )}
      </footer>
    </>
  )
}
