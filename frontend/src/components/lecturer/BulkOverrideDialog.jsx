import { useMemo, useState } from 'react'
import { saveOverrides } from '../../services/lecturer'
import { fromDueInput } from '../../utils/dueInput'
import Button from '../ui/Button'
import CloseButton from '../ui/CloseButton'
import DateTimeField from '../ui/DateTimeField'
import FieldLabel from '../ui/FieldLabel'
import NumberStepper from '../ui/NumberStepper'
import Modal from '../ui/Modal'
import SearchInput from '../ui/SearchInput'
import Textarea from '../ui/Textarea'

// Sama dengan batas di backend (schemas/lecturer/assignment.py) dan basis data.
const MAX_ATTEMPTS_LIMIT = 5
const REASON_MAX = 500

const wholeNumber = (text) => (/^\d$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= MAX_ATTEMPTS_LIMIT ? Number(text) : null)

/**
 * Pengaturan khusus yang sama untuk beberapa mahasiswa pada satu latihan: dosen mengisi aturannya dulu, lalu
 * mencentang mahasiswanya. students = mahasiswa yang masih di kelas; overrides = pengaturan khusus yang sudah ada
 * (akan ditimpa). Disimpan dalam satu transaksi, jadi semua tersimpan atau tidak sama sekali.
 */
export default function BulkOverrideDialog({ classId, scenario, students, overrides, onClose, onSaved }) {
  const [due, setDue] = useState('')
  const [attempts, setAttempts] = useState(String(Math.min(scenario.max_attempts + 1, MAX_ATTEMPTS_LIMIT)))
  const [reason, setReason] = useState('')
  const [query, setQuery] = useState('')
  const [selected, setSelected] = useState(() => new Set())
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const existing = useMemo(() => new Set(overrides.map((o) => o.student_id)), [overrides])
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase()
    return q ? students.filter((s) => s.name.toLowerCase().includes(q) || (s.npm || '').toLowerCase().includes(q)) : students
  }, [students, query])
  const allShownSelected = shown.length > 0 && shown.every((s) => selected.has(s.studentId))
  const overwritten = [...selected].filter((id) => existing.has(id)).length

  const toggle = (id) =>
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const toggleShown = () =>
    setSelected((prev) => {
      const next = new Set(prev)
      for (const s of shown) {
        if (allShownSelected) next.delete(s.studentId)
        else next.add(s.studentId)
      }
      return next
    })

  const submit = async (e) => {
    e.preventDefault()
    const maxAttempts = attempts.trim() === '' ? null : wholeNumber(attempts)
    if (attempts.trim() !== '' && maxAttempts === null) return setError(`Batas percobaan harus bilangan bulat 1 sampai ${MAX_ATTEMPTS_LIMIT}.`)
    if (!due && maxAttempts === null) return setError('Isi tenggat khusus, batas percobaan khusus, atau keduanya.')
    if (selected.size === 0) return setError('Pilih minimal satu mahasiswa.')
    setSaving(true)
    setError('')
    try {
      await saveOverrides(classId, scenario.id, {
        student_ids: [...selected],
        due_at: fromDueInput(due, null),
        max_attempts: maxAttempts,
        reason: reason.trim() || null,
      })
      onSaved(selected.size)
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <Modal labelledBy="bulk-override-title" onClose={onClose} className="w-[min(48rem,calc(100vw-1rem))] max-h-[calc(100vh-1rem)]">
      <form onSubmit={submit} noValidate>
        <div className="flex items-center gap-3 bg-brand-line text-ink py-3 pl-5 pr-3">
          <span className="material-symbols-outlined !text-[26px] text-accent" aria-hidden="true">groups</span>
          <div className="min-w-0">
            <h2 id="bulk-override-title" className="text-base font-bold font-display">Atur khusus</h2>
            <p className="text-[11px] text-slate-700 break-words">Beri tenggat atau batas percobaan yang berbeda dari kelas untuk mahasiswa tertentu.</p>
          </div>
          <CloseButton label="Batal" onClick={onClose} disabled={saving} className="ml-auto" />
        </div>
        <div className="flex flex-col gap-3 p-4 sm:p-5">
         <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 sm:gap-5">
          <fieldset className="flex flex-col gap-2">
            <legend className="mb-1"><FieldLabel label="Mahasiswa" required /></legend>
            <SearchInput value={query} onChange={setQuery} placeholder="Cari nama atau NPM" label="Cari mahasiswa" />
            <label className="flex items-center gap-2 px-1 text-xs font-semibold text-ink">
              <input type="checkbox" className="accent-brand w-4 h-4 shrink-0" checked={allShownSelected} disabled={shown.length === 0} onChange={toggleShown} />
              Pilih semua{query.trim() ? ' yang tampil' : ''}
            </label>
            <ul className="flex max-h-72 flex-col overflow-y-auto rounded-xl border border-slate-200 divide-y divide-slate-100">
              {shown.length === 0 && <li className="p-3 text-xs text-slate-600">Tidak ada mahasiswa yang cocok.</li>}
              {shown.map((s) => (
                <li key={s.studentId}>
                  <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 hover:bg-slate-50">
                    <input type="checkbox" className="accent-brand w-4 h-4 shrink-0" checked={selected.has(s.studentId)} onChange={() => toggle(s.studentId)} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-xs font-bold text-ink">{s.name}</span>
                      <span className="block text-[11px] text-slate-600">{s.npm || '-'}</span>
                    </span>
                    {existing.has(s.studentId) && <span className="shrink-0 text-[11px] text-slate-600">sudah ada pengaturan khusus</span>}
                  </label>
                </li>
              ))}
            </ul>
            <p aria-live="polite" className="text-[11px] text-slate-600">
              {selected.size} mahasiswa dipilih{overwritten > 0 && `, ${overwritten} di antaranya akan ditimpa pengaturan khusus yang baru`}.
            </p>
          </fieldset>
          <div className="flex flex-col gap-3 border-t border-slate-200 pt-3 sm:border-t-0 sm:border-l sm:pt-0 sm:pl-5">
          <div className="flex flex-col gap-1">
            <label htmlFor="bulk-attempts"><FieldLabel label="Batas percobaan khusus" /></label>
            <span id="bulk-attempts-help" className="text-[11px] leading-snug text-slate-600">
              Total percobaan per mahasiswa (1–{MAX_ATTEMPTS_LIMIT}), bukan tambahan. Kosong = ikut kelas.
            </span>
            <NumberStepper id="bulk-attempts" min={1} max={MAX_ATTEMPTS_LIMIT} allowEmpty
              value={attempts} onChange={setAttempts} aria-describedby="bulk-attempts-help" />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="bulk-due"><FieldLabel label="Tenggat khusus (WIB)" /></label>
            <span id="bulk-due-help" className="text-[11px] leading-snug text-slate-600">Kosong = ikut kelas</span>
            <DateTimeField id="bulk-due" value={due} onChange={setDue} aria-describedby="bulk-due-help" />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="bulk-reason"><FieldLabel label="Alasan" /></label>
            <span id="bulk-reason-help" className="text-[11px] leading-snug text-slate-600">Hanya terlihat oleh dosen</span>
            <Textarea id="bulk-reason" rows={2} maxLength={REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} aria-describedby="bulk-reason-help" />
          </div>
          </div>
         </div>

          {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
          <Button type="submit" icon="check" loading={saving} className="w-full min-h-11">
            {selected.size > 0 ? `Simpan untuk ${selected.size} mahasiswa` : 'Simpan'}
          </Button>
        </div>
      </form>
    </Modal>
  )
}
