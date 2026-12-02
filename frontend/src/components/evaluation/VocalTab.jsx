import { useCallback } from 'react'
import { useRequest } from '../../hooks/useRequest'
import { getObservations } from '../../services/sessions'
import { labelFor } from '../../utils/turnLabels'
import { ErrorState } from '../dashboard/SectionState'
import { TurnChips } from './Evidence'
import FaceSection from './FaceSection'

const num = (v, digits) => v.toLocaleString('id-ID', { maximumFractionDigits: digits })

// Hanya deskripsi dan perbandingan dengan diri sendiri; tanpa penilaian baik/buruk (Rubrik 2.6).
const MEASURES = [
  { key: 'speaking_rate', ratio: 'rate_ratio', icon: 'speed', title: 'Kecepatan bicara', unit: 'suku kata/detik', digits: 1 },
  { key: 'mean_pitch', ratio: 'pitch_ratio', icon: 'graphic_eq', title: 'Tinggi-rendah nada', unit: 'Hz', digits: 0 },
  { key: 'mean_energy', ratio: 'energy_ratio', icon: 'volume_up', title: 'Kekuatan suara terekam', unit: 'RMS', digits: 3 },
]

const card = 'bg-white rounded-xl p-4 shadow-xs border border-slate-100 flex flex-col gap-3'

/** Pengamatan vokal per giliran, dibandingkan dengan rata-rata mahasiswa sendiri dalam sesi ini. */
export default function VocalTab({ sessionId, turns, labels }) {
  const load = useCallback(() => getObservations(sessionId), [sessionId])
  const { data, error, reload } = useRequest(load)

  if (!data) {
    if (error) return <ErrorState message={`Pengamatan suara belum bisa dimuat. ${error.message}`} onRetry={reload} />
    return <p role="status" className="text-sm text-white/80">Memuat pengamatan suara...</p>
  }
  const { averages, turns: observations, min_turns_for_ratio: minTurns } = data.vocal
  const byTurn = Object.fromEntries(observations.map((o) => [o.turn_no, o]))
  const mine = turns.filter((t) => t.speaker === 'counselor')

  return (
    <>
      <section className={card}>
        <div>
          <h2 className="text-sm font-bold text-[#1e1a34]">Rata-rata suaramu di sesi ini</h2>
          <p className="text-[11px] text-slate-600">Bahan refleksi, tidak memengaruhi skor MITI. Perbandingan hanya dengan dirimu sendiri.</p>
        </div>
        {observations.length === 0 ? (
          <p className="text-xs text-slate-700">Belum ada pengamatan suara untuk sesi ini. Hanya giliran yang diucapkan yang diukur.</p>
        ) : (
          <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {MEASURES.map((m) => (
              <li key={m.key} className="rounded-xl p-3 bg-[#f0f3ff] flex flex-col gap-1">
                <span className="flex items-center gap-1.5 text-xs font-bold text-[#352f55]">
                  <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">{m.icon}</span>
                  {m.title}
                </span>
                {averages?.[m.key] == null ? (
                  <span className="text-xs text-slate-700">Butuh minimal {minTurns} giliran yang terukur.</span>
                ) : (
                  <span className="text-lg font-bold text-[#1e1a34]">
                    {num(averages[m.key], m.digits)} <span className="text-[11px] font-semibold text-slate-600">{m.unit}</span>
                  </span>
                )}
              </li>
            ))}
          </ul>
        )}
        <p className="text-[11px] text-slate-600">
          Kekuatan suara juga dipengaruhi mikrofon, jarak, dan lingkungan. Nada atau kecepatan tidak menunjukkan perasaan atau empati.
        </p>
      </section>

      {observations.length > 0 && (
        <ol className="flex flex-col gap-3">
          {mine.map((turn) => {
            const o = byTurn[turn.turn_no]
            return (
              <li key={turn.turn_no} className={card}>
                <div className="flex flex-wrap items-center gap-2">
                  <TurnChips turnNos={[turn.turn_no]} />
                  <p className="min-w-0 flex-1 text-xs italic text-slate-700 line-clamp-2" title={turn.content}>“{turn.content}”</p>
                </div>
                {!o?.usable ? (
                  <p className="text-xs text-slate-600">
                    {o?.note ?? (turn.input_mode === 'text' ? 'Diketik, jadi tidak diukur.' : `Pengamatan ${labelFor(labels, turn.turn_no)} tidak tersedia.`)}
                  </p>
                ) : (
                  <dl className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    {MEASURES.map((m) => (
                      <div key={m.key}>
                        <dt className="text-[11px] text-slate-600">{m.title}</dt>
                        <dd className="text-sm font-bold text-[#1e1a34]">
                          {o[m.key] == null ? 'Tidak tersedia' : `${num(o[m.key], m.digits)} ${m.unit}`}
                        </dd>
                        {o[m.ratio] != null && <dd className="text-[11px] text-[#352f55]">sekitar {num(o[m.ratio], 1)} kali rata-ratamu</dd>}
                      </div>
                    ))}
                  </dl>
                )}
                {o?.usable && o.note && <p className="text-[11px] text-amber-800">{o.note}</p>}
              </li>
            )
          })}
        </ol>
      )}
      {data.face && <FaceSection face={data.face} turns={turns} />}
    </>
  )
}
