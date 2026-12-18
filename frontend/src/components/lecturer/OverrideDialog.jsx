import { useState } from 'react'
import { useConfirm } from '../../hooks/useConfirm'
import { removeOverride, saveOverride } from '../../services/lecturer'
import { fromDueInput, toDueInput } from '../../utils/dueInput'
import { formatDateTime } from '../../utils/format'
import Button from '../ui/Button'
import CloseButton from '../ui/CloseButton'
import FieldLabel from '../ui/FieldLabel'
import Input from '../ui/Input'
import Modal from '../ui/Modal'
import Textarea from '../ui/Textarea'

// Sama dengan batas di backend (schemas/lecturer_assignment.py) dan basis data.
const MAX_ATTEMPTS_LIMIT = 5
const REASON_MAX = 500

const wholeNumber = (text) => (/^\d$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= MAX_ATTEMPTS_LIMIT ? Number(text) : null)

/**
 * Pengaturan khusus satu mahasiswa pada satu latihan: tenggat khusus dan/atau batas percobaan khusus.
 * Kolom yang dikosongkan mengikuti pengaturan kelas. `existing` diisi bila pengaturan khusus sudah ada.
 */
export default function OverrideDialog({ classId, scenario, student, existing, onClose, onSaved, onRemoved }) {
  const confirm = useConfirm()
  const [due, setDue] = useState(() => toDueInput(existing?.due_at))
  const [attempts, setAttempts] = useState(() => (existing ? (existing.max_attempts ?? '').toString() : String(Math.min(scenario.max_attempts + 1, MAX_ATTEMPTS_LIMIT))))
  const [reason, setReason] = useState(existing?.reason ?? '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    const maxAttempts = attempts.trim() === '' ? null : wholeNumber(attempts)
    if (attempts.trim() !== '' && maxAttempts === null) return setError(`Batas percobaan harus bilangan bulat 1 sampai ${MAX_ATTEMPTS_LIMIT}.`)
    if (!due && maxAttempts === null) return setError('Isi tenggat khusus, batas percobaan khusus, atau keduanya.')
    setSaving(true)
    setError('')
    try {
      await saveOverride(classId, scenario.id, student.studentId, {
        due_at: fromDueInput(due, existing?.due_at),
        max_attempts: maxAttempts,
        reason: reason.trim() || null,
      })
      onSaved()
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  const revoke = async () => {
    const ok = await confirm({
      title: 'Cabut pengaturan khusus?',
      message: `${student.name} akan kembali mengikuti tenggat dan batas percobaan kelas.`,
      confirmLabel: 'Cabut pengaturan khusus',
      danger: true,
    })
    if (!ok) return
    setSaving(true)
    try {
      await removeOverride(classId, scenario.id, student.studentId)
      onRemoved()
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <Modal labelledBy="override-title" onClose={onClose} className="w-[min(32rem,calc(100vw-1rem))] max-h-[calc(100vh-1rem)]">
      <form onSubmit={submit} noValidate>
        <div className="flex items-center gap-3 bg-brand-line text-ink py-3 pl-5 pr-3">
          <span className="material-symbols-outlined !text-[26px] text-accent" aria-hidden="true">more_time</span>
          <div className="min-w-0">
            <h2 id="override-title" className="text-base font-bold font-display">Pengaturan khusus mahasiswa</h2>
            <p className="text-[11px] text-slate-700 break-words">{student.name} · {scenario.title}</p>
          </div>
          <CloseButton label="Batal" onClick={onClose} disabled={saving} className="ml-auto" />
        </div>
        <div className="flex flex-col gap-3 p-4 sm:p-5">
          <dl className="grid grid-cols-2 gap-3 rounded-xl bg-brand-faint p-3">
            <div className="min-w-0">
              <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">Tenggat kelas</dt>
              <dd className="text-sm font-bold text-ink break-words">{scenario.due_at ? formatDateTime(scenario.due_at) : 'Tanpa tenggat'}</dd>
              {scenario.due_at && scenario.lock_after_due && <dd className="text-[11px] text-slate-600">Dikunci setelah tenggat</dd>}
            </div>
            <div>
              <dt className="text-[10px] font-semibold uppercase tracking-wide text-slate-600">Batas kelas</dt>
              <dd className="text-sm font-bold text-ink">{scenario.max_attempts} percobaan</dd>
            </div>
          </dl>
          <div className="flex flex-col gap-1">
            <label htmlFor="override-due"><FieldLabel label="Tenggat khusus (WIB)" /></label>
            <span id="override-due-help" className="text-[11px] leading-snug text-slate-600">Kosong = ikut kelas</span>
            <Input id="override-due" size="md" className="w-full" type="datetime-local" value={due} onChange={(e) => setDue(e.target.value)} aria-describedby="override-due-help" />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="override-attempts"><FieldLabel label="Batas percobaan khusus" /></label>
            <span id="override-attempts-help" className="text-[11px] leading-snug text-slate-600">Total percobaan mahasiswa ini, 1–{MAX_ATTEMPTS_LIMIT} (bukan tambahan). Kosong = ikut kelas</span>
            <Input id="override-attempts" size="md" type="number" inputMode="numeric" min={1} max={MAX_ATTEMPTS_LIMIT} step={1} className="w-28"
              value={attempts} onChange={(e) => setAttempts(e.target.value)} aria-describedby="override-attempts-help"
              aria-invalid={attempts.trim() !== '' && wholeNumber(attempts) === null} />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="override-reason"><FieldLabel label="Alasan" /></label>
            <span id="override-reason-help" className="text-[11px] leading-snug text-slate-600">Hanya terlihat oleh dosen</span>
            <Textarea id="override-reason" rows={2} maxLength={REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)} aria-describedby="override-reason-help" />
          </div>
          {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            {existing && <Button variant="ghost" onClick={revoke} disabled={saving} className="mr-auto min-h-10">Cabut pengaturan khusus</Button>}
            <Button type="submit" icon="check" loading={saving} className="min-h-10">Simpan</Button>
          </div>
        </div>
      </form>
    </Modal>
  )
}
