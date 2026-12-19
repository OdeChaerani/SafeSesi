import { useEffect, useRef, useState } from 'react'
import { createUser, uploadUserPhoto } from '../../services/admin'
import Button from '../ui/Button'
import BulkUserForm from './BulkUserForm'
import PhotoField from './PhotoField'
import Tabs from '../ui/Tabs'
import Collapse from '../ui/Collapse'
import FormField from '../ui/FormField'
import SidePanel from './SidePanel'
import { useTakenAccounts } from '../../hooks/useTakenAccounts'

const FIELDS_WITH_INPUT = ['name', 'email', 'npm', 'asal_institusi', 'nip']
const ROLES = [
  { value: 'student', label: 'Mahasiswa', icon: 'school' },
  { value: 'lecturer', label: 'Dosen', icon: 'psychology' },
]
const COUNT_TABS = [
  { id: 'one', label: 'Satu akun', icon: 'person' },
  { id: 'many', label: 'Banyak akun', icon: 'group_add', tour: 'admin-user-tab-many' },
]
const EMPTY = { name: '', email: '', role: 'student', npm: '', isExternal: false, institution: '', nip: '' }

/** Peringatan lunak (tidak memblokir): panjang nomor di luar kebiasaan setelah spasi dibuang. */
function lengthWarning(value, expected, label) {
  const length = value.replace(/\s/g, '').length
  return length && length !== expected ? `${label} ini ${length} karakter, bukan ${expected}. Periksa kembali.` : ''
}

/** Panel samping (dialog modal) berisi formulir pembuatan akun. Dipasang hanya selama terbuka. */
export default function UserFormPanel({ onClose, onCreated, onBulkDone }) {
  const [form, setForm] = useState(EMPTY)
  const [photo, setPhoto] = useState(null)
  const [isMany, setIsMany] = useState(false) // false: satu pengguna, true: banyak sekaligus
  const [bulkGuard, setBulkGuard] = useState(null)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [errorField, setErrorField] = useState(null)
  const nameRef = useRef(null)

  const { name, email, role, npm, isExternal, institution, nip } = form
  const isStudent = role === 'student'
  const isDirty = photo !== null || Object.keys(EMPTY).some((key) => key !== 'role' && form[key] !== EMPTY[key])

  useEffect(() => nameRef.current.focus(), [])

  // Kedua isian tetap terpasang saat berpindah pilihan, jadi keduanya ikut dijaga.
  const guard = bulkGuard ?? (isDirty ? { title: 'Tutup formulir?', message: 'Isian belum disimpan dan akan hilang.' } : null)

  const edit = (key) => (value) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    setError('')
    setErrorField(null)
  }

  // Email dan nomor induk diperiksa terpisah, agar satu isian yang belum lengkap tidak menahan yang lain.
  const id = isStudent ? (isExternal ? '' : npm.trim()) : nip.trim()
  const probes = []
  if (email.includes('@')) probes.push({ name: '-', email: email.trim(), role })
  if (id) probes.push({ name: '-', email: 'periksa@safesesi.id', role, [isStudent ? 'npm' : 'nip']: id })
  const { taken } = useTakenAccounts(probes)
  const takenFor = (field) => taken.find((t) => t.field === field)?.detail ?? ''
  const errorFor = (field) => (errorField === field ? error : takenFor(field))

  const handleSubmit = async (e, dismiss) => {
    e.preventDefault()
    if (isLoading || taken.length) return
    const missing = !name.trim() ? 'name' : !email.trim() ? 'email' : null
    if (missing) {
      setError(missing === 'name' ? 'Harap masukkan nama lengkap.' : 'Harap masukkan email pengguna.')
      setErrorField(missing)
      return
    }

    // Hanya isian milik role yang dipilih yang dikirim; backend menolak isian role lain.
    const profile = {}
    if (isStudent) {
      if (!isExternal) profile.npm = npm
      if (institution.trim() || isExternal) profile.asal_institusi = institution
    }
    if (role === 'lecturer') profile.nip = nip

    setIsLoading(true)
    setError('')
    setErrorField(null)
    try {
      const result = await createUser({ name: name.trim(), email: email.trim(), role, ...profile })
      // Akun sudah jadi; foto yang gagal diunggah tidak membatalkannya, hanya dilaporkan.
      let photoError = ''
      if (photo?.blob) {
        try {
          await uploadUserPhoto(result.user.id, photo.blob)
        } catch (err) {
          photoError = err.message
        }
      }
      dismiss(() => onCreated({ ...result, photoError }))
    } catch (err) {
      setError(err.message || 'Gagal membuat akun baru.')
      setErrorField(err.field)
      setIsLoading(false)
    }
  }

  return (
    <SidePanel
      title="Tambah pengguna"
      description="Akun menunggu aktivasi. Tautan aktivasi sekali pakai ditampilkan setelah akun dibuat."
      wide={isMany}
      guard={guard}
      busy={isLoading}
      closeTour="admin-user-tutup"
      onClose={onClose}
    >
      {({ requestClose, dismiss }) => (<>
        <div data-tour="admin-user-tabs" className="px-5 pt-3">
          <Tabs
            items={COUNT_TABS}
            value={isMany ? 'many' : 'one'}
            onChange={(id) => setIsMany(id === 'many')}
            label="Jumlah pengguna"
            stretch
            className="bg-white rounded-full border border-slate-200"
          />
        </div>

        <div className={isMany ? 'hidden' : 'contents'}>
        <form data-tour="admin-user-satu" id="user-form" onSubmit={(e) => handleSubmit(e, dismiss)} className="relative flex-1 min-h-0 overflow-y-auto px-5 py-3 flex flex-col gap-2.5">
          {error && !FIELDS_WITH_INPUT.includes(errorField) && (
            <div role="alert" className="ss-fade-in p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-center gap-2">
              <span className="material-symbols-outlined text-[18px]" aria-hidden="true">error</span>
              <span>{error}</span>
            </div>
          )}

          <PhotoField name={name} value={photo} onChange={setPhoto} disabled={isLoading} />

          <FormField
            id="user-name"
            label="Nama Lengkap"
            inputRef={nameRef}
            value={name}
            onChange={edit('name')}
            placeholder="Contoh: Nadia Maharani"
            required
            error={errorFor('name')}
          />
          <FormField
            id="user-email"
            label="Email Kampus"
            type="email"
            value={email}
            onChange={edit('email')}
            placeholder="Contoh: nadia@kampus.ac.id"
            required
            error={errorFor('email')}
          />

          <fieldset>
            <legend className="text-xs font-semibold mb-1.5">Peran Pengguna</legend>
            <div className="grid grid-cols-2 gap-3">
              {ROLES.map((option) => (
                <label
                  key={option.value}
                  className={`flex items-center gap-2 min-h-11 px-3 rounded-full border cursor-pointer text-xs transition focus-within:ring-2 focus-within:ring-brand ${
                    role === option.value
                      ? 'border-brand bg-surface-container-low text-brand font-bold'
                      : 'border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  <input
                    type="radio"
                    name="role"
                    value={option.value}
                    checked={role === option.value}
                    onChange={() => edit('role')(option.value)}
                    className="accent-brand"
                  />
                  <span className="material-symbols-outlined text-[18px]" aria-hidden="true">{option.icon}</span>
                  {option.label}
                </label>
              ))}
            </div>
          </fieldset>

          <div>
            <Collapse open={isStudent}>
              <div className="flex flex-col gap-3">
                <label className="flex items-center gap-2 min-h-10 text-sm cursor-pointer w-fit">
                  <input
                    type="checkbox"
                    checked={isExternal}
                    onChange={(e) => edit('isExternal')(e.target.checked)}
                    className="ss-check w-4 h-4 accent-brand"
                  />
                  Mahasiswa kampus lain (tanpa NPM)
                </label>
                {!isExternal && (
                  <FormField
                    id="user-npm"
                    label="NPM"
                    value={npm}
                    onChange={edit('npm')}
                    required={isStudent}
                    inputMode="numeric"
                    help="12 digit"
                    warning={lengthWarning(npm, 12, 'NPM')}
                    error={errorFor('npm')}
                  />
                )}
                <FormField
                  id="user-institution"
                  label={isExternal ? 'Asal institusi' : 'Asal institusi (opsional)'}
                  value={institution}
                  onChange={edit('institution')}
                  required={isStudent && isExternal}
                  error={errorFor('asal_institusi')}
                />
              </div>
            </Collapse>
            <Collapse open={role === 'lecturer'}>
              <FormField
                id="user-nip"
                label="NIP"
                value={nip}
                onChange={edit('nip')}
                required={role === 'lecturer'}
                inputMode="numeric"
                help="18 digit"
                warning={lengthWarning(nip, 18, 'NIP')}
                error={errorFor('nip')}
              />
            </Collapse>
          </div>
        </form>

        <footer className="flex justify-end gap-2 px-5 py-3 border-t border-slate-200">
          <Button variant="outline" onClick={requestClose} disabled={isLoading} className="min-h-10">
            Batal
          </Button>
          <Button type="submit" form="user-form" icon="person_add" loading={isLoading} disabled={taken.length > 0} className="min-h-10">
            {isLoading ? 'Membuat akun...' : 'Buat akun'}
          </Button>
        </footer>
        </div>

        <div className={isMany ? 'contents' : 'hidden'}>
          <BulkUserForm onClose={requestClose} onDone={onBulkDone} onGuard={setBulkGuard} />
        </div>
      </>)}
    </SidePanel>
  )
}
