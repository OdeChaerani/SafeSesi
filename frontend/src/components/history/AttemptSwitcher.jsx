import { useNavigate } from 'react-router-dom'
import { formatDateTime } from '../../utils/format'
import { usePrinting } from '../../context/printContext'
import Select from '../ui/Select'

const note = ({ status, evaluation_status: evaluation }) => {
  if (status !== 'completed') return 'belum selesai'
  return { none: 'belum dinilai', running: 'sedang dinilai', failed: 'gagal dinilai' }[evaluation]
}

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
            className="mt-0.5 max-w-full !h-8 !rounded-lg !text-xs font-bold"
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

/**
 * Kolom "Percobaan" dan "Sesi" di header: pindah antarsesi pada skenario dan konteks yang sama.
 * sessions = hasil numberSessions (bisa kosong bila riwayat gagal dimuat).
 * exact = false: riwayat terpotong atau tidak ada, jadi nomor disembunyikan dan sesi dikenali dari tanggalnya.
 */
export default function AttemptSwitcher({ session, sessions, exact }) {
  const current = sessions.find((item) => item.id === session.id)
  const oldestFirst = [...sessions].reverse()
  // Memilih percobaan membuka sesi terakhirnya.
  const latestOf = new Map(oldestFirst.map((item) => [item.rootId, item]))
  const numbered = exact && current
  const inAttempt = numbered ? oldestFirst.filter((item) => item.rootId === current.rootId) : current ? oldestFirst : []
  // Tanggal punya kolom sendiri di header; dipakai di sini hanya bila nomor tidak bisa dihitung.
  const label = (item) => (numbered ? `Sesi ${item.number}` : formatDateTime(item.started_at))

  return (
    <>
      <Picker
        term="Percobaan"
        value={numbered ? latestOf.get(current.rootId).id : undefined}
        options={
          numbered
            ? [...latestOf.values()].sort((a, b) => b.attempt - a.attempt).map((item) => [item.id, `Percobaan ${item.attempt}`])
            : []
        }
        text={numbered ? current.attempt : '-'}
      />
      <Picker
        term="Sesi"
        value={session.id}
        options={inAttempt.map((item) => [item.id, note(item) ? `${label(item)} (${note(item)})` : label(item)])}
        text={numbered ? current.number : '-'}
      />
    </>
  )
}
