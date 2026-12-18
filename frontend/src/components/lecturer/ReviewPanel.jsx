import { useState } from 'react'
import { Link } from 'react-router-dom'
import { useConfirm } from '../../hooks/useConfirm'
import { useToasts } from '../../hooks/useToasts'
import { removeReview, saveReview } from '../../services/lecturer'
import { formatDateTime, formatScore } from '../../utils/format'
import Button from '../ui/Button'
import FieldLabel from '../ui/FieldLabel'
import Input from '../ui/Input'
import Panel from '../ui/Panel'
import Textarea from '../ui/Textarea'

const NOTE_MAX = 2000
const SCORE_MAX = 100

const parseScore = (text) => (/^\d{1,3}$/.test(text.trim()) && Number(text) <= SCORE_MAX ? Number(text) : null)

function Note({ review }) {
  return (
    <li className="flex flex-col border border-slate-100 rounded-lg p-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 text-[11px] text-slate-600">
          <p className="font-bold text-ink break-words">{review.reviewer_name}</p>
          <p className="whitespace-nowrap">{formatDateTime(review.reviewed_at)}</p>
        </div>
        <span className="shrink-0 rounded-full bg-brand-soft text-brand text-xs font-bold px-2.5 py-0.5">Nilai {review.score}</span>
      </div>
      {review.note
        ? <p className="mt-2 text-xs leading-relaxed text-ink whitespace-pre-wrap break-words">{review.note}</p>
        : <p className="mt-2 text-xs italic text-slate-600">Tanpa catatan tertulis.</p>}
    </li>
  )
}

function Average({ average, count }) {
  return (
    <p className="text-xs text-slate-700">
      Rata-rata nilai{count > 1 && <> dari <b className="text-ink">{count} dosen</b></>}:{' '}
      <b className="text-base font-display text-ink">{formatScore(average)}</b>
      <span className="text-slate-500"> / {SCORE_MAX}</span>
    </p>
  )
}

/** Nilai dan catatan dosen versi ringkas untuk PDF; hanya dipanggil saat ada penilaian. */
export function PrintReviews({ reviews, average }) {
  return (
    <section aria-label="Penilaian dosen" className="break-inside-avoid rounded-xl border border-slate-200 p-3">
      <h2 className="text-xs font-bold text-ink">
        Penilaian dosen
        <span className="font-normal text-slate-600"> · rata-rata {formatScore(average)} / {SCORE_MAX}{reviews.length > 1 && ` dari ${reviews.length} dosen`}</span>
      </h2>
      <ul className="mt-1.5 flex flex-col gap-1 text-[11px] leading-snug text-ink">
        {reviews.map((r) => (
          <li key={r.reviewer_id}>
            <b>{r.reviewer_name}</b> · Nilai {r.score}
            {r.note && <span className="whitespace-pre-wrap text-slate-700"> — {r.note}</span>}
          </li>
        ))}
      </ul>
    </section>
  )
}

/** Nilai dan catatan dosen untuk mahasiswa pemilik sesi. Kartu tetap tampil saat belum ada penilaian. */
export function StudentNotes({ reviews, average }) {
  return (
    <Panel as="section" round="2xl" data-tour="evaluasi-nilai-dosen" className="p-4 flex flex-col gap-3">
      <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
        <span className="material-symbols-outlined text-brand !text-[20px]" aria-hidden="true">rate_review</span>
        Nilai dan catatan dosen
      </h2>
      {reviews.length ? (
        <>
          <div className="rounded-xl border border-slate-200 p-3">
            <p className="text-xs text-slate-600">
              Rata-rata nilai{reviews.length > 1 && <> dari <b className="text-ink">{reviews.length} dosen</b></>}
            </p>
            <p className="mt-0.5 text-ink">
              <b className="text-3xl font-display text-brand">{formatScore(average)}</b>
              <span className="text-xs text-slate-600"> / {SCORE_MAX}</span>
            </p>
            <div role="img" aria-label={`Nilai ${formatScore(average)} dari ${SCORE_MAX}`} className="mt-2 h-2 rounded-full bg-slate-100 overflow-hidden">
              <div className="ss-grow-x h-full rounded-full bg-brand-muted" style={{ width: `${Math.min(100, average)}%` }} />
            </div>
          </div>
          <h3 className="text-[10px] font-bold uppercase tracking-wide text-slate-600">Catatan</h3>
          {/* Kartu ini disamakan tingginya dengan header; catatan terakhir mengisi sisanya. */}
          <ul className="flex flex-1 flex-col gap-2 [&>li:last-child]:flex-1">
            {reviews.map((r) => <Note key={r.reviewer_id} review={r} />)}
          </ul>
        </>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-1 rounded-xl border border-dashed border-slate-200 px-3 py-6 text-center">
          <span className="material-symbols-outlined text-slate-500 !text-[28px]" aria-hidden="true">hourglass_empty</span>
          <p className="text-xs text-slate-600">Belum ada nilai dari dosen untuk sesi ini.</p>
        </div>
      )}
    </Panel>
  )
}

/** Penilaian dosen: nilai 0-100 (wajib) dan catatan (opsional), disimpan manual bukan otomatis saat halaman dibuka. */
export default function ReviewPanel({ sessionId, reviews, average, gradedElsewhere, onChanged }) {
  const mine = reviews.find((r) => r.is_mine)
  const others = reviews.filter((r) => !r.is_mine)
  const { addToast } = useToasts()
  const confirm = useConfirm()
  const [score, setScore] = useState(mine ? String(mine.score) : '')
  const [note, setNote] = useState(mine?.note ?? '')
  const [busy, setBusy] = useState(false)
  const value = parseScore(score)
  const blocked = Boolean(gradedElsewhere) && !mine

  const run = async (action, success) => {
    setBusy(true)
    try {
      await action()
      addToast('success', success)
      onChanged()
    } catch (err) {
      addToast('error', err.message)
    } finally {
      setBusy(false)
    }
  }

  const cancel = async () => {
    const ok = await confirm({
      title: 'Batalkan nilai?',
      message: 'Nilai dan catatan pada sesi ini akan dihapus. Mahasiswa tidak akan melihatnya lagi.',
      confirmLabel: 'Batalkan nilai',
      danger: true,
    })
    if (ok) run(() => removeReview(sessionId).then(() => { setScore(''); setNote('') }), 'Nilai dibatalkan.')
  }

  return (
    <Panel as="section" round="2xl" data-tour="evaluasi-penilaian" className="p-4 flex flex-col gap-2.5">
      <div className="flex flex-col gap-0.5">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-ink">Penilaian dosen</h2>
          <span className={`shrink-0 text-[11px] font-semibold px-2 py-0.5 rounded-full ${mine ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'}`}>
            {mine ? 'Sudah dinilai' : 'Belum dinilai'}
          </span>
        </div>
        <p className="text-[11px] text-slate-600">
          Nilai, catatan, dan nama peninjau terlihat oleh mahasiswa.
          {mine && <> Dinilai {formatDateTime(mine.reviewed_at)}.</>}
        </p>
      </div>

      {blocked && (
        <p role="status" className="rounded-xl bg-amber-50 border border-amber-200 p-3 text-xs text-amber-900">
          Nilai {gradedElsewhere.score} sudah diberikan pada sesi lain untuk tugas ini. Satu dosen hanya menilai satu sesi per tugas.{' '}
          <Link to={`/evaluasi/${gradedElsewhere.session_id}`} className="font-bold underline">Buka sesi itu</Link>, batalkan nilainya bila ingin menilai sesi ini.
        </p>
      )}

      <div className="flex flex-col gap-1">
        <label htmlFor="nilai-dosen"><FieldLabel label={`Nilai (0–${SCORE_MAX})`} required /></label>
        <Input
          id="nilai-dosen"
          size="md"
          type="number"
          inputMode="numeric"
          min={0}
          max={SCORE_MAX}
          step={1}
          value={score}
          onChange={(e) => setScore(e.target.value)}
          disabled={blocked}
          aria-invalid={score !== '' && value === null}
          className="w-28"
        />
        {score !== '' && value === null && <p role="alert" className="text-[11px] text-rose-700">Isi bilangan bulat 0 sampai {SCORE_MAX}.</p>}
      </div>

      <div className="flex flex-1 flex-col gap-1">
        <label htmlFor="catatan-dosen"><FieldLabel label="Catatan" /></label>
        <Textarea
          id="catatan-dosen"
          value={note}
          onChange={(e) => setNote(e.target.value)}
          maxLength={NOTE_MAX}
          rows={2}
          disabled={blocked}
          className="flex-1 min-h-16"
        />
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Button
          size="sm"
          icon="task_alt"
          className="min-h-9"
          disabled={busy || blocked || value === null}
          onClick={() => run(() => saveReview(sessionId, value, note), 'Nilai tersimpan.')}
        >
          {mine ? 'Simpan perubahan' : 'Simpan nilai'}
        </Button>
        {mine && (
          <Button size="sm" variant="outline" className="min-h-9" disabled={busy} onClick={cancel}>
            Batalkan nilai
          </Button>
        )}
        <span className="ml-auto text-[11px] text-slate-500">{note.length}/{NOTE_MAX}</span>
      </div>

      {reviews.length > 1 && <Average average={average} count={reviews.length} />}
      {others.length > 0 && (
        <>
          <h3 className="text-xs font-bold text-ink mt-1">Penilaian dosen lain</h3>
          <ul className="flex flex-col gap-2">
            {others.map((r) => <Note key={r.reviewer_id} review={r} />)}
          </ul>
        </>
      )}
    </Panel>
  )
}
