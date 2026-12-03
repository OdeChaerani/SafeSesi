import { useEffect, useRef, useState } from 'react'
import { createClass, updateClass } from '../../services/admin'
import Button from '../ui/Button'

const inputClass =
  'w-full h-10 px-3.5 bg-slate-50 text-[#1e1a34] text-sm rounded-xl border border-slate-300 outline-none transition focus:bg-white focus:border-[#352f55] focus:ring-2 focus:ring-[#352f55]/40'

/** Modal tambah kelas, atau ubah kelas bila `cls` diberikan. Dipasang hanya selama terbuka; showModal() membuat halaman di belakang inert. */
export default function ClassFormModal({ cls, onClose, onSaved }) {
  const dialogRef = useRef(null)
  const nameRef = useRef(null)
  const [form, setForm] = useState({ name: cls?.name ?? '', academic_year: cls?.academic_year ?? '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
    if (!dialogRef.current.open) dialogRef.current.showModal()
    nameRef.current.focus()
  }, [])

  const submit = async (e) => {
    e.preventDefault()
    setSaving(true)
    setError('')
    try {
      onSaved(cls ? await updateClass(cls.id, form) : await createClass(form))
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="class-modal-title"
      onClose={onClose}
      onClick={(e) => e.target === dialogRef.current && !saving && onClose()}
      className="m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl p-0 shadow-xl backdrop:bg-black/40"
    >
      <form onSubmit={submit} className="flex flex-col gap-3 p-5">
        <h2 id="class-modal-title" className="text-base font-bold text-[#1e1a34]">{cls ? 'Ubah kelas' : 'Tambah kelas'}</h2>
        <label className="flex flex-col gap-1 text-xs font-semibold text-[#1e1a34]">
          Nama kelas
          <input ref={nameRef} className={inputClass} value={form.name} maxLength={100} required placeholder="Contoh: Konseling MI A" onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-[#1e1a34]">
          Tahun akademik
          <input className={inputClass} value={form.academic_year} maxLength={20} required placeholder="2026/2027" onChange={(e) => setForm({ ...form, academic_year: e.target.value })} />
        </label>
        {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose} disabled={saving} className="min-h-10">Batal</Button>
          <Button type="submit" icon={cls ? 'check' : 'add'} loading={saving} className="min-h-10">{cls ? 'Simpan' : 'Buat kelas'}</Button>
        </div>
      </form>
    </dialog>
  )
}
