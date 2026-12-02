import { useCallback, useState } from 'react'
import { useRequest } from '../../hooks/useRequest'
import { getObservations } from '../../services/sessions'
import { formatClock } from '../../utils/format'
import { highlightTurns, sessionSpanMs } from '../../utils/observationView'
import { labelFor } from '../../utils/turnLabels'
import { ErrorState } from '../dashboard/SectionState'
import { TurnChips } from './Evidence'
import FaceSection from './FaceSection'
import SectionHeader from './SectionHeader'

const num = (v, digits) => v.toLocaleString('id-ID', { maximumFractionDigits: digits })

// Hanya deskripsi dan perbandingan dengan diri sendiri; tanpa penilaian baik/buruk (Rubrik 2.6).
const MEASURES = [
  { key: 'speaking_rate', ratio: 'rate_ratio', icon: 'speed', title: 'Kecepatan bicara', short: 'Kecepatan', unit: 'suku kata/detik', digits: 1 },
  { key: 'mean_pitch', ratio: 'pitch_ratio', icon: 'graphic_eq', title: 'Tinggi-rendah nada', short: 'Nada', unit: 'Hz', digits: 0 },
  { key: 'mean_energy', ratio: 'energy_ratio', icon: 'volume_up', title: 'Kekuatan suara terekam', short: 'Kekuatan', unit: 'RMS', digits: 3 },
]

const card = 'bg-white rounded-xl p-4 shadow-xs border border-slate-100 flex flex-col gap-3'
const BAR = { counselor: '#352f55', client: '#d4cdf7', highlight: '#f5b51b' }
const focusRing = 'focus-visible:ring-2 focus-visible:ring-[#f5b51b] outline-none'

// Tinggi batang: rasio 1,0 di tengah, 2,0 atau lebih penuh; batang terendah tetap terlihat.
const barHeight = (ratio) => `${Math.min(100, Math.max(10, (ratio / 2) * 100))}%`

function Legend({ color, children, hollow }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-700">
      <span className="h-2.5 w-2.5 rounded-full" style={hollow ? { border: `1.5px dashed ${color}` } : { background: color }} aria-hidden="true" />
      {children}
    </span>
  )
}

function Timeline({ turns, byTurn, measure, highlights, selected, onSelect, labels }) {
  const clocks = [turns[0], turns[Math.floor((turns.length - 1) / 2)], turns.at(-1)]
  return (
    <div>
      <div className="relative grid h-32 items-end gap-[3px] overflow-x-auto rounded-xl bg-[#f0f3ff] px-3 pb-2 pt-3" style={{ gridTemplateColumns: `repeat(${turns.length}, minmax(5px, 1fr))` }}>
        <span className="pointer-events-none absolute inset-x-3 top-1/2 border-t border-dashed border-[#352f55]/25" aria-hidden="true" />
        {turns.map((turn) => {
          if (turn.speaker !== 'counselor') {
            return <span key={turn.turn_no} className="w-full max-w-[22px] justify-self-center rounded-full" style={{ height: '28%', background: BAR.client }} aria-hidden="true" />
          }
          const o = byTurn[turn.turn_no]
          const ratio = o?.usable ? o[measure.ratio] : null
          const hot = highlights.includes(turn.turn_no)
          const label = `${labelFor(labels, turn.turn_no)}, ${ratio == null ? 'tidak terukur' : `${measure.title.toLowerCase()} sekitar ${num(ratio, 1)} kali rata-ratamu`}`
          return (
            <button
              key={turn.turn_no}
              type="button"
              title={label}
              aria-label={label}
              aria-pressed={selected === turn.turn_no}
              onClick={() => onSelect(turn.turn_no)}
              className={`relative z-10 w-full max-w-[22px] cursor-pointer justify-self-center rounded-full transition-transform hover:scale-x-125 ${focusRing} ${selected === turn.turn_no ? 'ring-2 ring-[#352f55] ring-offset-1' : ''}`}
              style={
                ratio == null
                  ? { height: '10%', border: `1.5px dashed ${BAR.counselor}`, background: 'transparent' }
                  : { height: barHeight(ratio), background: hot ? BAR.highlight : BAR.counselor }
              }
            />
          )
        })}
      </div>
      <div className="mt-1 flex justify-between px-1 text-[11px] tabular-nums text-slate-600" aria-hidden="true">
        {clocks.map((t, i) => <span key={i}>{formatClock(t.start_ms ?? 0)}</span>)}
      </div>
    </div>
  )
}

function Moment({ turn, o, labels, highlighted }) {
  return (
    <li className={card}>
      <div className="flex flex-wrap items-center gap-2">
        <TurnChips turnNos={[turn.turn_no]} />
        <span className="text-[11px] tabular-nums text-slate-600">{formatClock(turn.start_ms ?? 0)}</span>
        {highlighted && <span className="rounded-full bg-[#fef3c7] px-2 py-0.5 text-[10px] font-semibold text-[#7a5600]">selisih terbesar dari rata-ratamu</span>}
      </div>
      <p className="rounded-lg bg-[#f0f3ff] px-3 py-2 text-xs italic text-slate-700 line-clamp-3" title={turn.content}>“{turn.content}”</p>
      {!o?.usable ? (
        <p className="text-xs text-slate-600">
          {o?.note ?? (turn.input_mode === 'text' ? 'Diketik, jadi tidak diukur.' : `Pengamatan ${labelFor(labels, turn.turn_no)} tidak tersedia.`)}
        </p>
      ) : (
        <dl className="grid grid-cols-3 gap-2">
          {MEASURES.map((m) => (
            <div key={m.key} className="rounded-lg bg-[#f7f8ff] p-2">
              <dt className="text-[11px] text-slate-600">{m.short}</dt>
              <dd className="text-sm font-bold text-[#1e1a34]">
                {o[m.ratio] != null ? `×${num(o[m.ratio], 1)}` : 'Tidak tersedia'}
                {o[m.ratio] != null && <span className="text-[11px] font-semibold text-slate-600"> rata-ratamu</span>}
              </dd>
              <dd className="text-[11px] text-slate-600">{o[m.key] == null ? 'Tidak tersedia' : `${num(o[m.key], m.digits)} ${m.unit}`}</dd>
            </div>
          ))}
        </dl>
      )}
      {o?.usable && o.note && <p className="text-[11px] text-amber-800">{o.note}</p>}
    </li>
  )
}

/** Pengamatan vokal per giliran, dibandingkan dengan rata-rata mahasiswa sendiri dalam sesi ini; lalu ekspresi wajah. */
export default function VocalTab({ sessionId, turns, labels }) {
  const load = useCallback(() => getObservations(sessionId), [sessionId])
  const { data, error, reload } = useRequest(load)
  const [measureKey, setMeasureKey] = useState(MEASURES[0].key)
  const [selected, setSelected] = useState(null)

  if (!data) {
    if (error) return <ErrorState message={`Pengamatan suara belum bisa dimuat. ${error.message}`} onRetry={reload} />
    return <p role="status" className="text-sm text-slate-700">Memuat pengamatan suara...</p>
  }
  const { averages, turns: observations, min_turns_for_ratio: minTurns } = data.vocal
  const byTurn = Object.fromEntries(observations.map((o) => [o.turn_no, o]))
  const mine = turns.filter((t) => t.speaker === 'counselor')
  const measure = MEASURES.find((m) => m.key === measureKey)
  const highlights = highlightTurns(observations)
  const shown = selected ? [selected] : highlights
  const turnByNo = Object.fromEntries(turns.map((t) => [t.turn_no, t]))
  const span = sessionSpanMs(turns)

  return (
    <>
      <aside className="flex items-start gap-3 rounded-xl bg-[#ede9fe] p-3.5">
        <span className="material-symbols-outlined !text-[22px] text-[#352f55]" aria-hidden="true">info</span>
        <div>
          <p className="text-[11px] font-bold uppercase tracking-wider text-[#352f55]">Pemberitahuan metodologis</p>
          <p className="text-xs text-slate-700">Pengamatan deskriptif untuk refleksi. Terpisah dari skor MITI dan tidak menyimpulkan empati atau keadaan psikologismu.</p>
        </div>
      </aside>

      <SectionHeader number="01" kicker="Dinamika vokal" title="Suara & ritme tuturan" chip={span > 0 ? `${formatClock(span)} durasi sesi` : undefined} />
      <section className={card}>
        <div>
          <h3 className="text-sm font-bold text-[#1e1a34]">Rata-rata suaramu di sesi ini</h3>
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
        <>
          <section className={card}>
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="text-sm font-bold text-[#1e1a34]">Peta suara per giliran</h3>
                <p className="text-[11px] text-slate-600">Tinggi batang: perbandingan {measure.title.toLowerCase()} dengan rata-ratamu. Garis putus-putus adalah rata-ratamu.</p>
              </div>
              <div className="flex gap-1" role="group" aria-label="Ukuran yang ditampilkan">
                {MEASURES.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    aria-pressed={m.key === measureKey}
                    onClick={() => setMeasureKey(m.key)}
                    className={`min-h-8 cursor-pointer rounded-lg px-2.5 text-xs font-semibold ${focusRing} ${m.key === measureKey ? 'bg-[#352f55] text-white' : 'bg-[#ede9fe] text-[#352f55] hover:bg-[#ddd6fe]'}`}
                  >
                    {m.short}
                  </button>
                ))}
              </div>
            </div>
            <Timeline turns={turns} byTurn={byTurn} measure={measure} highlights={highlights} selected={selected} onSelect={(n) => setSelected(selected === n ? null : n)} labels={labels} />
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <Legend color={BAR.counselor}>Tuturanmu</Legend>
              <Legend color={BAR.client}>Respons klien</Legend>
              <Legend color={BAR.highlight}>Selisih terbesar dari rata-ratamu</Legend>
              <Legend color={BAR.counselor} hollow>Tidak terukur</Legend>
            </div>
          </section>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-bold text-white">{selected ? 'Giliran yang dipilih' : 'Giliran dengan selisih terbesar dari rata-ratamu'}</h3>
            {selected && (
              <button type="button" onClick={() => setSelected(null)} className={`min-h-8 cursor-pointer rounded-lg px-2 text-xs font-bold text-white hover:underline ${focusRing}`}>
                Kembali ke selisih terbesar
              </button>
            )}
          </div>
          {shown.length === 0 ? (
            <p className="text-xs text-white/80">Belum ada perbandingan: butuh minimal {minTurns} giliran yang terukur. Pilih batang pada peta untuk melihat satu giliran.</p>
          ) : (
            <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2">
              {shown.filter((n) => turnByNo[n]).map((n) => (
                <Moment key={n} turn={turnByNo[n]} o={byTurn[n]} labels={labels} highlighted={highlights.includes(n)} />
              ))}
            </ul>
          )}

          <details className="group rounded-xl border border-slate-100 bg-white p-3 shadow-xs">
            <summary className={`cursor-pointer text-xs font-bold text-[#352f55] ${focusRing}`}>Rincian semua giliran ({mine.length})</summary>
            <ol className="mt-3 flex flex-col gap-2">
              {mine.map((turn) => {
                const o = byTurn[turn.turn_no]
                return (
                  <li key={turn.turn_no} className="flex flex-col gap-1 rounded-lg bg-[#f7f8ff] p-2.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <TurnChips turnNos={[turn.turn_no]} />
                      <p className="min-w-0 flex-1 text-xs italic text-slate-700 line-clamp-1" title={turn.content}>“{turn.content}”</p>
                    </div>
                    {!o?.usable ? (
                      <p className="text-xs text-slate-600">
                        {o?.note ?? (turn.input_mode === 'text' ? 'Diketik, jadi tidak diukur.' : `Pengamatan ${labelFor(labels, turn.turn_no)} tidak tersedia.`)}
                      </p>
                    ) : (
                      <p className="text-xs text-slate-700">
                        {MEASURES.map((m) => `${m.short} ${o[m.key] == null ? 'tidak tersedia' : `${num(o[m.key], m.digits)} ${m.unit}`}${o[m.ratio] != null ? ` (sekitar ${num(o[m.ratio], 1)} kali rata-ratamu)` : ''}`).join(' · ')}
                      </p>
                    )}
                  </li>
                )
              })}
            </ol>
          </details>
        </>
      )}

      {data.face && <FaceSection face={data.face} turns={turns} />}
    </>
  )
}
