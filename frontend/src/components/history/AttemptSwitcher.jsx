import { useNavigate } from 'react-router-dom'
import { formatDateTime } from '../../utils/format'

const note = ({ status, evaluation_status: evaluation }) => {
  if (status !== 'completed') return 'belum selesai'
  return { none: 'belum dinilai', running: 'sedang dinilai', failed: 'gagal dinilai' }[evaluation]
}

// Satu kolom info header: dropdown; teks biasa hanya bila tidak ada pilihan (riwayat tidak lengkap).
function Picker({ term, value, options, text }) {
  const navigate = useNavigate()
  return (
    <div className="min-w-0">
      <dt className="text-[11px] text-slate-600">{term}</dt>
      <dd className="text-sm font-bold text-[#1e1a34]">
        {options.length > 0 ? (
          <select
            aria-label={term}
            value={value}
            onChange={(e) => navigate(`/evaluasi/${e.target.value}`)}
            className="mt-0.5 max-w-full min-h-8 pl-2 pr-7 bg-slate-50 text-xs font-bold rounded-lg border border-slate-300 cursor-pointer outline-none focus:border-[#352f55] focus:ring-2 focus:ring-[#352f55]/40"
          >
            {options.map(([id, label]) => (
              <option key={id} value={id}>{label}</option>
            ))}
          </select>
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
