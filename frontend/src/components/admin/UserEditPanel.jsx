import { useEffect, useRef, useState } from 'react'
import { useTakenAccounts } from '../../hooks/useTakenAccounts'
import { deleteUserPhoto, updateUser, uploadUserPhoto } from '../../services/admin'
import { getRoleLabel } from '../../services/auth'
import { formatNip } from '../../utils/format'
import Button from '../ui/Button'
import FormField from '../ui/FormField'
import PhotoField from './PhotoField'
import SidePanel from './SidePanel'

/**
 * Ubah akun (nama, email, NPM atau asal institusi, NIP) dan fotonya. Hanya isian yang berubah yang dikirim.
 * onSaved({ photoError }): photoError terisi bila data tersimpan tetapi foto gagal diunggah.
 */
export default function UserEditPanel({ user, onClose, onSaved }) {
  const [form, setForm] = useState({
    name: user.name,
    email: user.email,
    npm: user.npm ?? '',
    asal_institusi: user.asal_institusi ?? '',
    nip: user.nip ?? '',
  })
  const [photo, setPhoto] = useState(null)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState({ field: null, message: '' })
  const nameRef = useRef(null)
  useEffect(() => nameRef.current.focus(), [])
  const isStudent = user.role === 'student'
  const isLecturer = user.role === 'lecturer'

  const set = (key) => (value) => {
    setForm((prev) => ({ ...prev, [key]: key === 'nip' ? value.replace(/\s/g, '') : value }))
    setError({ field: null, message: '' })
  }

  const profileKeys = isStudent ? ['npm', 'asal_institusi'] : isLecturer ? ['nip'] : []
  const changes = {}
  for (const key of ['name', 'email', ...profileKeys]) {
    const before = key === 'name' || key === 'email' ? user[key] : (user[key] ?? '')
    if (form[key].trim() !== before) changes[key] = form[key].trim()
  }
  const dirty = Object.keys(changes).length > 0 || photo !== null

  // Hanya isian yang benar-benar berganti yang diperiksa, agar data milik akun ini sendiri tidak dianggap ganda.
  const squash = (value) => (value ?? '').replace(/\s/g, '').toLowerCase()
  const isNew = (key) => squash(form[key]) !== '' && squash(form[key]) !== squash(user[key])
  const probes = []
  if (isNew('email') && form.email.includes('@')) probes.push({ name: '-', email: form.email.trim(), role: user.role })
  const idKey = isStudent ? 'npm' : isLecturer ? 'nip' : null
  if (idKey && isNew(idKey)) probes.push({ name: '-', email: 'periksa@safesesi.id', role: user.role, [idKey]: form[idKey].trim() })
  const { taken } = useTakenAccounts(probes)

  const submit = async (e, dismiss) => {
    e.preventDefault()
    if (taken.length) return
    if (!form.name.trim()) return setError({ field: 'name', message: 'Harap masukkan nama lengkap.' })
    if (!form.email.trim()) return setError({ field: 'email', message: 'Harap masukkan email.' })
    setSaving(true)
    setError({ field: null, message: '' })
    try {
      if (Object.keys(changes).length > 0) await updateUser(user.id, changes)
    } catch (err) {
      setError({ field: err.field, message: err.message })
      setSaving(false)
      return
    }
    let photoError = ''
    try {
      if (photo?.blob) await uploadUserPhoto(user.id, photo.blob)
      else if (photo?.remove) await deleteUserPhoto(user.id)
    } catch (err) {
      photoError = err.message
    }
    dismiss(() => onSaved({ photoError }))
  }

  const fieldError = (field) => (error.field === field ? error.message : (taken.find((t) => t.field === field)?.detail ?? ''))
  const input = (key, label, props = {}) => (
    <FormField id={`edit-${key}`} label={label} value={key === 'nip' ? formatNip(form[key]) : form[key]} onChange={set(key)} disabled={saving} error={fieldError(key)} {...props} />
  )

  return (
    <SidePanel
      title="Ubah akun"
      description={`${getRoleLabel(user.role)} · peran tidak bisa diubah`}
      guard={dirty ? { title: 'Tutup formulir?', message: 'Perubahan belum disimpan dan akan hilang.' } : null}
      busy={saving}
      onClose={onClose}
    >
      {({ dismiss }) => (<>
        <form id="edit-user-form" onSubmit={(e) => submit(e, dismiss)} noValidate className="relative flex-1 min-h-0 overflow-y-auto px-5 py-3 flex flex-col gap-2.5">
          <PhotoField user={user} name={form.name} value={photo} onChange={setPhoto} disabled={saving} />
          {input('name', 'Nama Lengkap', { required: true, inputRef: nameRef })}
          {input('email', 'Email Kampus', { required: true, type: 'email', autoComplete: 'off' })}
          {isStudent && input('npm', 'NPM', { help: 'Kosongkan bagi mahasiswa kampus lain', inputMode: 'numeric' })}
          {isStudent && input('asal_institusi', 'Asal institusi', { help: 'Wajib bila NPM kosong' })}
          {isLecturer && input('nip', 'NIP', { required: true, help: '18 digit', inputMode: 'numeric' })}
          {error.message && !error.field && <p role="alert" className="text-xs font-semibold text-rose-700">{error.message}</p>}
        </form>
        <footer className="flex justify-end gap-2 px-5 py-3 border-t border-slate-200">
          <Button type="submit" form="edit-user-form" icon="check" loading={saving} disabled={!dirty || taken.length > 0} className="w-full min-h-10">Simpan</Button>
        </footer>
      </>)}
    </SidePanel>
  )
}
