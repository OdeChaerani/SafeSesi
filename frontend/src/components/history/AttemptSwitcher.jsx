import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { formatDateTime } from '../../utils/format'
import { SHORT_SESSION_S } from '../../utils/evaluationShared'
import { DURATION_FILTERS, EVALUATION_FILTERS, matchesAttemptFilter, summarizeAttempts } from '../../utils/sessionNumbers'
import { usePrinting } from '../../context/printContext'
import Select from '../ui/Select'

const note = ({ status, evaluation_status: evaluation }) => {
  if (status !== 'completed') return 'belum selesai'
  return { none: 'belum dinilai', running: 'sedang dinilai', failed: 'gagal dinilai' }[evaluation]
}

// Penyaring percobaan baru ditawarkan bila percobaannya sudah banyak.
const FILTER_FROM = 6

// Satu kolom info header: dropdown; teks biasa hanya bila tidak ada pilihan (riwayat tidak lengkap).
function Picker({ term, value, options, text }) {
  const navigate = useNavigate()
  const printing = usePrinting() // PDF: teks biasa, bukan dropdown
  return (
    <div className="min-w-0">
      <dt className="text-xs text-slate-600">{term}</dt>
      <dd className="text-xs font-bold text-ink">
        {printing ? (
          options.find(([id]) => id === value)?.[1] ?? text
        ) : options.length > 0 ? (
          <Select
            aria-label={term}
            value={value}
            onChange={(e) => navigate(`/evaluasi/${e.target.value}`, { replace: true })}
            size="xs"
            className="mt-0.5 max-w-full font-bold"
          >
            {options.map(([id, label]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </Select>
        ) : (
          text
        )}
      </dd>
    </div>
  )
}

// Penyaring: label tampak seperti kolom lain di header.
function FilterSelect({ label, value, onChange, options }) {
  return (
    <div className="min-w-0">
      <div className="text-xs text-slate-600">{label}</div>
      <Select aria-label={label} value={value} onChange={(e) => onChange(e.target.value)} size="xs" className="w-full font-bold">
      {options.map(([key, text, count]) => (
        <option key={key} value={key}>{`${text} (${count})`}</option>
      ))}
      </Select>
    </div>
  )
}

/**
 * Judul "Sesi" (penyaring rata kanan) dan kolom "Percobaan" + "Sesi" dan "Sesi" di header: pindah antarsesi pada skenario dan konteks yang sama.
 * sessions = hasil numberSessions (bisa kosong bila riwayat gagal dimuat).
 * exact = false: riwayat terpotong atau tidak ada, jadi nomor disembunyikan dan sesi dikenali dari tanggalnya.
 */
export default function AttemptSwitcher({ session, sessions, exact, action = null }) {
  const printing = usePrinting()
  const [duration, setDuration] = useState('all')
  const [evaluation, setEvaluation] = useState('all')
  const [open, setOpen] = useState(false)
  const current = sessions.find((item) => item.id === session.id)
  const oldestFirst = [...sessions].reverse()
  // Memilih percobaan membuka sesi terakhirnya.
  const latestOf = new Map(oldestFirst.map((item) => [item.rootId, item]))
  const numbered = exact && current
  const inAttempt = numbered ? oldestFirst.filter((item) => item.rootId === current.rootId) : current ? oldestFirst : []
  // Tanggal punya kolom sendiri di header; dipakai di sini hanya bila nomor tidak bisa dihitung.
  const label = (item) => (numbered ? `Sesi ${item.number}` : formatDateTime(item.started_at))

  const attempts = numbered ? summarizeAttempts(sessions) : []
  const filtering = numbered && !printing && attempts.length >= FILTER_FROM
  // Percobaan yang sedang dibuka selalu tetap ada di daftar, walau tidak cocok dengan penyaringnya.
  const passes = (entry, d, e) => matchesAttemptFilter(entry, d, SHORT_SESSION_S) && matchesAttemptFilter(entry, e, SHORT_SESSION_S)
  const shown = attempts.filter((entry) => !filtering || entry.rootId === current.rootId || passes(entry, duration, evaluation))

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="text-[10px] font-bold uppercase tracking-wide text-slate-600">Sesi</h2>
        <div data-noprint className="ml-auto flex items-center gap-1">
        {filtering && (
          <button
            type="button"
            aria-expanded={open}
            data-tour="evaluasi-filter"
            onClick={() => setOpen((v) => !v)}
            className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-bold text-slate-600 transition hover:bg-slate-100"
          >
            <span className="material-symbols-outlined !text-[16px]" aria-hidden="true">tune</span>
            Filter{duration !== 'all' || evaluation !== 'all' ? ` (${(duration !== 'all') + (evaluation !== 'all')})` : ''}
          </button>
        )}
        {action}
        </div>
      </div>
      {filtering && open && (
        <div className="grid grid-cols-2 gap-3">
            <FilterSelect
              label="Durasi"
              value={duration}
              onChange={setDuration}
              options={DURATION_FILTERS.map(([key, text]) => [key, text, attempts.filter((entry) => passes(entry, key, evaluation)).length])}
            />
            <FilterSelect
              label="Evaluasi"
              value={evaluation}
              onChange={setEvaluation}
              options={EVALUATION_FILTERS.map(([key, text]) => [key, text, attempts.filter((entry) => passes(entry, duration, key)).length])}
            />
        </div>
      )}
      <dl className="grid grid-cols-2 gap-3">
      <Picker
        term="Percobaan"
        value={numbered ? latestOf.get(current.rootId).id : undefined}
        options={numbered ? shown.map((entry) => [entry.latest.id, `Percobaan ${entry.attempt}`]) : []}
        text={numbered ? current.attempt : '-'}
      />
      <Picker
        term="Sesi"
        value={session.id}
        options={inAttempt.map((item) => [item.id, note(item) ? `${label(item)} (${note(item)})` : label(item)])}
        text={numbered ? current.number : '-'}
      />
      </dl>
    </>
  )
}
