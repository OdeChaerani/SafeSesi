import { useState } from 'react'
import { removeReview, saveReview } from '../../services/lecturer'
import { formatDateTime } from '../../utils/format'
import Button from '../ui/Button'

const NOTE_MAX = 2000

function Note({ review }) {
  return (
    <li className="border border-slate-100 rounded-lg p-3">
      <p className="text-[11px] text-slate-600">
        <b className="text-[#1e1a34]">{review.reviewer_name}</b> · {formatDateTime(review.reviewed_at)}
      </p>
      {review.note ? (
        <p className="mt-1 text-xs text-[#1e1a34] whitespace-pre-wrap break-words">{review.note}</p>
      ) : (
        <p className="mt-1 text-xs text-slate-500">Ditandai tanpa catatan.</p>
      )}
    </li>
  )
}

/** Catatan dosen untuk mahasiswa pemilik sesi. Tidak menampilkan apa pun bila belum ada catatan. */
export function StudentNotes({ reviews }) {
  if (!reviews.length) return null
  return (
    <section className="bg-white rounded-xl border border-slate-100 shadow-xs p-4 flex flex-col gap-2">
      <h2 className="text-sm font-bold text-[#1e1a34]">Catatan dosen</h2>
      <ul className="flex flex-col gap-2">
        {reviews.map((r) => <Note key={r.reviewer_id} review={r} />)}
      </ul>
    </section>
  )
}

/** Tinjauan dosen: penandaan manual (bukan otomatis saat halaman dibuka) dengan catatan opsional, tanpa nilai. */
export default function ReviewPanel({ sessionId, reviews, onChanged }) {
  const mine = reviews.find((r) => r.is_mine)
  const others = reviews.filter((r) => !r.is_mine)
  const [note, setNote] = useState(mine?.note ?? '')
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState(null) // { isError, text }

  const run = async (action, success) => {
    setBusy(true)
    setMessage(null)
    try {
      await action()
      setMessage({ isError: false, text: success })
      onChanged()
    } catch (err) {
      setMessage({ isError: true, text: err.message })
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="bg-white rounded-xl border border-slate-100 shadow-xs p-4 flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold text-[#1e1a34]">Tinjauan dosen</h2>
        <span className={`text-[11px] font-semibold px-2 py-0.5 rounded-full ${mine ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'}`}>
          {mine ? `Sudah kamu tinjau · ${formatDateTime(mine.reviewed_at)}` : 'Belum kamu tinjau'}
        </span>
      </div>
      <label htmlFor="catatan-dosen" className="text-xs text-slate-700">
        Catatan (opsional). Terlihat oleh mahasiswa beserta namamu.
      </label>
      <textarea
        id="catatan-dosen"
        value={note}
        onChange={(e) => setNote(e.target.value)}
        maxLength={NOTE_MAX}
        rows={4}
        className="w-full text-xs text-[#1e1a34] bg-slate-50 border border-slate-300 rounded-xl p-3 outline-none focus:bg-white focus:border-[#352f55] focus:ring-2 focus:ring-[#352f55]/40"
      />
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" icon="task_alt" className="min-h-9" disabled={busy} onClick={() => run(() => saveReview(sessionId, note), 'Tersimpan.')}>
          {mine ? 'Simpan catatan' : 'Tandai sudah ditinjau'}
        </Button>
        {mine && (
          <Button
            size="sm"
            variant="outline"
            className="min-h-9"
            disabled={busy}
            onClick={() => run(() => removeReview(sessionId).then(() => setNote('')), 'Tanda dibatalkan.')}
          >
            Batalkan tanda (catatan ikut terhapus)
          </Button>
        )}
        <span className="text-[11px] text-slate-500">{note.length}/{NOTE_MAX}</span>
        <span role="status" className={`text-xs ${message?.isError ? 'text-rose-700' : 'text-emerald-700'}`}>{message?.text}</span>
      </div>
      {others.length > 0 && (
        <>
          <h3 className="text-xs font-bold text-[#1e1a34] mt-1">Tinjauan dosen lain</h3>
          <ul className="flex flex-col gap-2">
            {others.map((r) => <Note key={r.reviewer_id} review={r} />)}
          </ul>
        </>
      )}
    </section>
  )
}
