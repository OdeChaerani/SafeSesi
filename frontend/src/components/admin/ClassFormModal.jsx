import { useEffect, useRef, useState } from 'react'
import { createClass, updateClass } from '../../services/admin'
import Button from '../ui/Button'
import Input from '../ui/Input'
import Modal from '../ui/Modal'

/** Modal tambah kelas, atau ubah kelas bila `cls` diberikan. Dipasang hanya selama terbuka; showModal() membuat halaman di belakang inert. */
export default function ClassFormModal({ cls, onClose, onSaved }) {
  const nameRef = useRef(null)
  const [form, setForm] = useState({ name: cls?.name ?? '', academic_year: cls?.academic_year ?? '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  useEffect(() => {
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
    <Modal labelledBy="class-modal-title" onClose={onClose} closeOnBackdrop={!saving} className="w-[min(26rem,calc(100vw-2rem))]">
      <form onSubmit={submit}>
        <h2 id="class-modal-title" className="bg-brand-line px-5 py-4 text-base font-bold font-display text-ink">{cls ? 'Ubah kelas' : 'Tambah kelas'}</h2>
        <div className="flex flex-col gap-3 p-5">
        <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
          Nama kelas
          <Input size="md" className="w-full" ref={nameRef} value={form.name} maxLength={100} required placeholder="Contoh: Konseling MI A" onChange={(e) => setForm({ ...form, name: e.target.value })} />
        </label>
        <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
          Tahun akademik
          <Input size="md" className="w-full" value={form.academic_year} maxLength={20} required placeholder="2026/2027" onChange={(e) => setForm({ ...form, academic_year: e.target.value })} />
        </label>
        {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
        <div className="flex justify-end gap-2 pt-1">
          <Button variant="ghost" onClick={onClose} disabled={saving} className="min-h-10">Batal</Button>
          <Button type="submit" icon={cls ? 'check' : 'add'} loading={saving} className="min-h-10">{cls ? 'Simpan' : 'Buat kelas'}</Button>
        </div>
        </div>
      </form>
    </Modal>
  )
}
