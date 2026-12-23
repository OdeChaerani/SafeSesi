import { useState } from 'react'
import { deleteAttempt, deleteClientHistory, deleteSession } from '../../services/sessions'
import { formatDateTime, formatDuration } from '../../utils/format'
import Button from '../ui/Button'
import CloseButton from '../ui/CloseButton'
import Modal from '../ui/Modal'

const NOTES = ['Riwayat yang dihapus tidak tampil lagi dan tidak bisa dikembalikan dari aplikasi.', 'Latihan kelas tidak ikut terhapus.']
const seconds = (items) => items.reduce((sum, item) => sum + (item.duration_seconds ?? 0), 0)

/** Rangka dialog hapus: judul, isi, galat dari backend (ditampilkan apa adanya), dan tombol. */
function Shell({ title, subtitle, onClose, onConfirm, blockedBy = 0, children }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (e) => {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await onConfirm()
    } catch (err) {
      setError(err.message)
      setBusy(false)
    }
  }
  return (
    <Modal labelledBy="delete-title" onClose={onClose} dismissable={!busy} className="w-[min(28rem,calc(100vw-1rem))] max-h-[calc(100vh-1rem)]">
      <form onSubmit={submit}>
        <div className="flex items-center gap-3 bg-brand-line py-3 pl-5 pr-3 text-ink">
          <span className="material-symbols-outlined !text-[24px]" aria-hidden="true">delete</span>
          <div className="min-w-0">
            <h2 id="delete-title" className="text-base font-bold font-display">{title}</h2>
            <p className="break-words text-[11px] text-slate-700">{subtitle}</p>
          </div>
          <CloseButton label="Batal" onClick={onClose} disabled={busy} className="ml-auto" />
        </div>
        <div className="flex flex-col gap-3 p-4 sm:p-5">
          {children}
          <div className="flex flex-col gap-1 text-xs text-slate-600">{NOTES.map((note) => <p key={note}>{note}</p>)}</div>
          {blockedBy > 0 && <p role="alert" className="rounded-lg bg-amber-50 p-2.5 text-xs text-amber-800">Ada {blockedBy} sesi yang belum selesai. Akhiri sesi itu dulu sebelum menghapus.</p>}
          {error && <p role="alert" className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-700">{error}</p>}
          <Button type="submit" variant="danger" loading={busy} disabled={blockedBy > 0} className="w-full min-h-11">Hapus</Button>
        </div>
      </form>
    </Modal>
  )
}

/**
 * Dari halaman evaluasi: sesi yang sedang dibuka, seluruh percobaannya, atau seluruh riwayat dengan klien ini.
 * record = sesi ini bernomor (hasil numberSessions); sesi yang sudah punya lanjutan tidak bisa dihapus sendirian.
 */
export function DeleteSessionDialog({ record, siblings, exact, onClose, onDeleted }) {
  const inAttempt = siblings.filter((item) => item.rootId === record.rootId)
  const known = exact && record.number != null
  const clientAttempts = new Set(siblings.map((item) => item.rootId)).size
  const blocked = record.hasNext
  const [mode, setMode] = useState(blocked ? 'attempt' : 'session')
  // Sesi yang belum selesai di cakupan pilihan saat ini menahan penghapusan (backend juga menolaknya).
  const scope = { session: [record], attempt: inAttempt, all: siblings }[mode]
  const unfinished = scope.filter((item) => item.status !== 'completed').length
  const option = (value, title, detail, disabled = false) => (
    <label className={`flex items-start gap-2.5 rounded-xl border p-3 ${disabled ? 'cursor-not-allowed opacity-60' : 'cursor-pointer'} ${mode === value ? (value === 'all' ? 'border-rose-300 bg-rose-50' : 'border-brand bg-brand-faint') : 'border-slate-200'}`}>
      <input type="radio" name="delete-mode" disabled={disabled} className="mt-0.5 h-4 w-4 shrink-0 accent-brand" checked={mode === value} onChange={() => setMode(value)} />
      <span className="min-w-0">
        <span className="block text-sm font-semibold text-ink">{title}</span>
        <span className="block text-xs text-slate-600">{detail}</span>
      </span>
    </label>
  )
  return (
    <Shell
      title="Hapus riwayat"
      subtitle={known ? `Percobaan ${record.attempt}, sesi ${record.number}` : formatDateTime(record.started_at)}
      onClose={onClose}
      blockedBy={unfinished}
      onConfirm={async () => {
        if (mode === 'session') await deleteSession(record.id)
        else if (mode === 'attempt') await deleteAttempt(record.id)
        else await deleteClientHistory(record.scenario_id)
        onDeleted(mode === 'session' ? record.parent_session_id : null)
      }}
    >
      {option(
        'session',
        'Sesi ini saja',
        blocked
          ? 'Tidak tersedia: sesi ini sudah punya sesi lanjutan. Hapus sesi lanjutannya lebih dulu, atau hapus seluruh percobaan.'
          : `${formatDateTime(record.started_at)} · ${formatDuration(record.duration_seconds)}`,
        blocked,
      )}
      {option(
        'attempt',
        'Seluruh percobaan ini',
        known
          ? `${inAttempt.length} sesi (sesi pertama dan semua lanjutannya), total ${formatDuration(seconds(inAttempt))}`
          : 'Sesi pertama beserta semua sesi lanjutannya.',
      )}
      {option(
        'all',
        `Seluruh riwayat dengan ${record.client_name || 'klien ini'}`,
        `${exact ? `${clientAttempts} percobaan, ` : ''}${siblings.length} sesi, total ${formatDuration(seconds(siblings))}.`,
      )}
    </Shell>
  )
}
