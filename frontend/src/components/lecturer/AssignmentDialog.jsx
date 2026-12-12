import { useCallback, useEffect, useState } from 'react'
import { useRequest } from '../../hooks/useRequest'
import { assignScenario, changeAssignment, listAssignableScenarios } from '../../services/lecturer'
import { fromDueInput, toDueInput } from '../../utils/dueInput'
import { avatarThumb } from '../simulation/avatarModels'
import Avatar from '../ui/Avatar'
import Badge from '../ui/Badge'
import Button from '../ui/Button'
import FieldLabel from '../ui/FieldLabel'
import Input from '../ui/Input'
import SearchInput from '../ui/SearchInput'
import Modal from '../ui/Modal'

// Sama dengan batas di backend (schemas/lecturer_assignment.py) dan basis data.
const MAX_ATTEMPTS_LIMIT = 5
const MAX_SESSIONS_LIMIT = 5

const wholeNumber = (text, max) => (/^\d{1,2}$/.test(text.trim()) && Number(text) >= 1 && Number(text) <= max ? Number(text) : null)

const SOURCES = [
  { id: 'milik', label: 'Buatan sendiri', hint: 'Skenario yang dibuat dosen sendiri.', match: (s) => s.owned },
  { id: 'katalog', label: 'Katalog umum', hint: 'Skenario umum di luar buatan sendiri. Mahasiswa juga bisa memakainya untuk latihan mandiri.', match: (s) => !s.owned },
]

/** Profil klien dan ringkasan satu skenario. */
function ScenarioProfile({ scenario }) {
  const details = [scenario.client_age && `${scenario.client_age} tahun`, scenario.client_gender, scenario.client_role].filter(Boolean).join(' · ')
  return (
    <span className="flex flex-col gap-2 min-w-0 text-xs break-words">
      <span className="flex items-center gap-2.5 pr-6">
        <Avatar name={scenario.client_name || '?'} src={avatarThumb(scenario.client_avatar_file, scenario.client_gender)} className="w-12 h-12 text-sm" />
        <span className="min-w-0">
          <span className="block font-bold text-ink">{scenario.client_name}</span>
          <span className="block text-[11px] text-slate-600">{details}</span>
        </span>
      </span>
      <span className="block text-sm font-bold text-ink leading-snug">{scenario.title}</span>
      {scenario.initial_summary && <span className="block text-slate-600 leading-relaxed line-clamp-3">{scenario.initial_summary}</span>}
      {scenario.change_target && (
        <span className="block border-l-4 border-accent pl-2 text-[11px] text-ink line-clamp-2">
          <b>Target:</b> {scenario.change_target}
        </span>
      )}
    </span>
  )
}

/** Daftar pilihan skenario. Hanya ringkasan publik. */
function ScenarioPicker({ classId, selected, onSelect, preselect }) {
  const load = useCallback(() => listAssignableScenarios(classId), [classId])
  const { data, error, reload } = useRequest(load)
  const [source, setSource] = useState('milik')
  const [search, setSearch] = useState('')

  useEffect(() => {
    const found = data?.find((s) => String(s.id) === preselect && !s.assigned)
    if (found) onSelect(found)
  }, [data, preselect, onSelect])

  if (data === undefined) {
    if (!error) return <p role="status" className="text-xs text-slate-600">Memuat skenario...</p>
    return (
      <div role="alert" className="flex flex-wrap items-center gap-2 text-xs text-rose-700">
        Skenario belum bisa dimuat. {error.message}
        <Button variant="outline" size="sm" onClick={reload}>Coba lagi</Button>
      </div>
    )
  }
  const needle = search.trim().toLowerCase()
  const shown = data.filter(SOURCES.find((s) => s.id === source).match)
    .filter((s) => !needle || `${s.title} ${s.client_name ?? ''}`.toLowerCase().includes(needle))

  return (
    <fieldset className="flex flex-col gap-2 min-w-0">
      <legend className="text-xs font-semibold text-ink mb-1">Skenario</legend>
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex gap-0.5 rounded-xl bg-slate-100 p-1">
          {SOURCES.map((src) => (
            <button key={src.id} type="button" aria-pressed={source === src.id} onClick={() => setSource(src.id)}
              className={`min-h-8 px-3 rounded-lg text-xs font-semibold cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-brand ${source === src.id ? 'bg-white text-ink shadow-xs' : 'text-slate-600 hover:text-ink'}`}>
              {src.label} ({data.filter(src.match).length})
            </button>
          ))}
        </div>
        <SearchInput className="flex-1 min-w-40" value={search} onChange={setSearch} placeholder="Cari judul atau nama klien" label="Cari skenario" />
        {source === 'milik' && (
          <Button to={`/dosen/skenario/baru?kelas=${classId}`} variant="outline" size="sm" icon="add" className="min-h-10">Buat skenario baru</Button>
        )}
      </div>
      <p className="text-[11px] text-slate-600">{SOURCES.find((src) => src.id === source).hint}</p>
      <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[45vh] overflow-y-auto p-0.5">
        {shown.map((sc) => {
          const checked = selected?.id === sc.id
          return (
            <li key={sc.id} className="min-w-0">
              <label className={`relative flex flex-col gap-2 h-full rounded-2xl border-2 p-3 transition focus-within:ring-2 focus-within:ring-brand ${checked ? 'border-brand bg-brand-soft' : 'border-slate-200 bg-white'} ${sc.assigned ? 'opacity-55' : 'cursor-pointer hover:border-brand/50'}`}>
                <input type="radio" name="skenario" className="sr-only" disabled={sc.assigned} checked={checked} onChange={() => onSelect(sc)} />
                <span className={`material-symbols-outlined absolute right-2.5 top-2.5 !text-[22px] ${checked ? 'text-brand' : 'text-slate-300'}`} aria-hidden="true">
                  {checked ? 'check_circle' : 'radio_button_unchecked'}
                </span>
                <ScenarioProfile scenario={sc} />
                <span className="mt-auto flex flex-wrap gap-1.5">
                  {sc.visibility === 'catalog' ? <Badge variant="success" icon="public">Katalog</Badge> : <Badge icon="school">Kelas</Badge>}
                  {sc.assigned && <Badge variant="warning" icon="task_alt">Sudah ada di kelas</Badge>}
                </span>
              </label>
            </li>
          )
        })}
      </ul>
      {shown.length === 0 && (
        <p className="rounded-xl bg-brand-faint p-4 text-center text-xs text-slate-600">
          {needle ? 'Tidak ada skenario yang cocok.' : 'Belum ada skenario di sini.'}
        </p>
      )}
    </fieldset>
  )
}

/**
 * Tambah latihan (pilih skenario lalu atur tenggat), atau ubah tenggat bila `assignment` diberikan.
 * Dipasang hanya selama terbuka.
 */
export default function AssignmentDialog({ classId, assignment, preselect, onClose, onSaved }) {
  const [selected, setSelected] = useState(null)
  const [due, setDue] = useState(() => toDueInput(assignment?.due_at))
  const [lock, setLock] = useState(Boolean(assignment?.lock_after_due))
  const [attempts, setAttempts] = useState(String(assignment?.max_attempts ?? 1))
  const [sessions, setSessions] = useState(String(assignment?.required_sessions ?? 1))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')

  const submit = async (e) => {
    e.preventDefault()
    if (!assignment && !selected) return setError('Pilih skenario terlebih dahulu.')
    if (lock && !due) return setError('Isi tenggat bila latihan dikunci setelah tenggat.')
    const maxAttempts = wholeNumber(attempts, MAX_ATTEMPTS_LIMIT)
    const requiredSessions = wholeNumber(sessions, MAX_SESSIONS_LIMIT)
    if (maxAttempts === null) return setError(`Batas percobaan harus bilangan bulat 1 sampai ${MAX_ATTEMPTS_LIMIT}.`)
    if (requiredSessions === null) return setError(`Jumlah sesi per percobaan harus bilangan bulat 1 sampai ${MAX_SESSIONS_LIMIT}.`)
    setSaving(true)
    setError('')
    const body = { due_at: fromDueInput(due, assignment?.due_at), lock_after_due: lock, max_attempts: maxAttempts, required_sessions: requiredSessions }
    try {
      if (assignment) await changeAssignment(classId, assignment.id, body)
      else await assignScenario(classId, { ...body, scenario_id: selected.id })
      onSaved()
    } catch (err) {
      setError(err.message)
      setSaving(false)
    }
  }

  return (
    <Modal labelledBy="assignment-title" onClose={onClose} className="w-[min(44rem,calc(100vw-1rem))] max-h-[calc(100vh-1rem)]">
      <form onSubmit={submit} noValidate>
        <div className="flex items-center gap-3 bg-brand-line text-ink px-5 py-4">
          <span className="material-symbols-outlined !text-[26px] text-accent" aria-hidden="true">{assignment ? 'event' : 'assignment_add'}</span>
          <div className="min-w-0">
            <h2 id="assignment-title" className="text-base font-bold font-display">{assignment ? 'Ubah pengaturan latihan' : 'Tambah latihan'}</h2>
            <p className="text-[11px] text-slate-700">{assignment ? 'Berlaku untuk seluruh mahasiswa di kelas ini.' : 'Pilih skenario, lalu atur tenggat dan percobaannya.'}</p>
          </div>
        </div>
        <div className="flex flex-col gap-3 p-4 sm:p-5">
        {assignment ? (
          <div className="rounded-2xl border border-slate-200 p-3"><ScenarioProfile scenario={assignment} /></div>
        ) : (
          <ScenarioPicker classId={classId} selected={selected} onSelect={setSelected} preselect={preselect} />
        )}
        {selected?.visibility === 'catalog' && (
          <p className="text-xs text-amber-800">Skenario ini ada di katalog, jadi mahasiswa juga bisa berlatih mandiri dengannya di luar tugas kelas.</p>
        )}
        <div className="flex flex-col gap-2 rounded-2xl bg-brand-faint p-3">
        <label className="flex flex-col gap-1 text-xs font-semibold text-ink">
          Tenggat (WIB), boleh kosong
          <Input size="md" className="w-full" type="datetime-local" value={due} onChange={(e) => { setDue(e.target.value); if (!e.target.value) setLock(false) }} />
        </label>
        <label className="flex items-start gap-2 text-xs font-semibold text-ink">
          <input type="checkbox" className="accent-brand w-4 h-4 shrink-0" checked={lock} disabled={!due} onChange={(e) => setLock(e.target.checked)} />
          Kunci setelah tenggat: mahasiswa tidak bisa memulai sesi baru
        </label>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-2xl bg-brand-faint p-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="max-percobaan"><FieldLabel label="Batas percobaan" required /></label>
            <span id="max-percobaan-help" className="text-[11px] leading-snug text-slate-600">
              Berapa kali mahasiswa boleh memulai dari awal (maks. {MAX_ATTEMPTS_LIMIT}). Sesi lanjutan tidak dihitung.
            </span>
            <Input id="max-percobaan" size="md" type="number" inputMode="numeric" min={1} max={MAX_ATTEMPTS_LIMIT} step={1} className="w-28"
              value={attempts} onChange={(e) => setAttempts(e.target.value)} aria-describedby="max-percobaan-help" aria-invalid={wholeNumber(attempts, MAX_ATTEMPTS_LIMIT) === null} />
          </div>
          <div className="flex flex-col gap-1">
            <label htmlFor="sesi-percobaan"><FieldLabel label="Sesi per percobaan" required /></label>
            <span id="sesi-percobaan-help" className="text-[11px] leading-snug text-slate-600">
              Jumlah sesi (dengan lanjutan) agar satu percobaan dianggap lengkap (maks. {MAX_SESSIONS_LIMIT}).
            </span>
            <Input id="sesi-percobaan" size="md" type="number" inputMode="numeric" min={1} max={MAX_SESSIONS_LIMIT} step={1} className="w-28"
              value={sessions} onChange={(e) => setSessions(e.target.value)} aria-describedby="sesi-percobaan-help" aria-invalid={wholeNumber(sessions, MAX_SESSIONS_LIMIT) === null} />
          </div>
        </div>
        {error && <p role="alert" className="text-xs font-semibold text-rose-700">{error}</p>}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
          {selected && <p className="mr-auto min-w-0 text-xs text-slate-600 break-words">Dipilih: <b className="text-ink">{selected.title}</b></p>}
          <Button variant="ghost" onClick={onClose} disabled={saving} className="min-h-10">Batal</Button>
          <Button type="submit" icon="check" loading={saving} className="min-h-10">{assignment ? 'Simpan' : 'Tambahkan'}</Button>
        </div>
        </div>
      </form>
    </Modal>
  )
}
