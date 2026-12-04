import { useCallback, useState } from 'react'
import { useRequest } from '../../hooks/useRequest'
import { getObservations } from '../../services/sessions'
import { percentFromAverage, sessionSpanMs, standoutTurns, voiceSummarySentences } from '../../utils/observationView'
import { formatClock } from '../../utils/format'
import { labelFor } from '../../utils/turnLabels'
import { ErrorState } from '../dashboard/SectionState'
import Card, { EmptyNote } from './Card'
import FaceSection from './FaceSection'
import ObservationNote from './ObservationNote'
import StandoutMoments from './StandoutMoments'
import { useChartTip } from './useChartTip'

const num = (v, digits) => v.toLocaleString('id-ID', { maximumFractionDigits: digits })

// Hanya deskripsi dan perbandingan dengan diri sendiri; tanpa penilaian baik/buruk (Rubrik 2.6).
const MEASURES = [
  { key: 'speaking_rate', ratio: 'rate_ratio', icon: 'speed', tone: 'bg-brand-soft', title: 'Kecepatan bicara', short: 'Kecepatan', unit: 'suku kata/detik', digits: 1 },
  { key: 'mean_pitch', ratio: 'pitch_ratio', icon: 'graphic_eq', tone: 'bg-cream', title: 'Tinggi-rendah nada', short: 'Nada', unit: 'Hz', digits: 0 },
  { key: 'mean_energy', ratio: 'energy_ratio', icon: 'volume_up', tone: 'bg-pink-soft', title: 'Kekuatan suara terekam', short: 'Kekuatan', unit: 'RMS', digits: 3 },
]

const BAR = { counselor: '#352f55', client: '#d4cdf7', highlight: '#f5b51b' }
const focusRing = 'focus-visible:ring-2 focus-visible:ring-accent outline-none'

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

function Timeline({ turns, byTurn, measure, highlights, labels }) {
  const { bind, tip } = useChartTip()
  const clocks = [turns[0], turns[Math.floor((turns.length - 1) / 2)], turns.at(-1)]
  return (
    <div className="relative">
      {tip}
      <div className="relative grid h-32 items-end gap-[3px] overflow-x-auto rounded-xl bg-surface-container-low px-3 pb-2 pt-3" style={{ gridTemplateColumns: `repeat(${turns.length}, minmax(5px, 1fr))` }}>
        <span className="pointer-events-none absolute inset-x-3 top-1/2 border-t border-dashed border-brand/25" aria-hidden="true" />
        {turns.map((turn, index) => {
          const delay = { animationDelay: `${Math.min(index * 25, 500)}ms` }
          const heading = `${labelFor(labels, turn.turn_no)} · ${formatClock(turn.start_ms ?? 0)}`
          if (turn.speaker !== 'counselor') {
            return <span key={turn.turn_no} {...bind(heading, 'Respons klien', 'Suara klien tidak diukur')} className="ss-grow-y w-full max-w-[22px] justify-self-center rounded-full" style={{ height: '28%', background: BAR.client, ...delay }} aria-hidden="true" />
          }
          const o = byTurn[turn.turn_no]
          const ratio = o?.usable ? o[measure.ratio] : null
          const hot = highlights.includes(turn.turn_no)
          const percent = ratio != null && percentFromAverage(ratio, measure.ratio)
          const measured = ratio == null ? `${measure.title}: tidak terukur` : `${measure.title}: ${percent ? `${percent} dari` : 'sama dengan'} rata-rata sesi`
          const label = `${labelFor(labels, turn.turn_no)}, ${measured.toLowerCase()}`
          return (
            <span
              key={turn.turn_no}
              role="img"
              tabIndex={0}
              aria-label={label}
              {...bind(
                heading,
                measured,
                ratio != null && o[measure.key] != null && `Terukur ${num(o[measure.key], measure.digits)} ${measure.unit}`,
                hot && 'Ada di Momen yang menonjol',
              )}
              className="ss-grow-y relative z-10 w-full max-w-[22px] justify-self-center rounded-full transition-[filter] duration-150 hover:brightness-125 outline-none focus-visible:ring-2 focus-visible:ring-accent"
              style={{
                ...delay,
                ...(ratio == null
                  ? { height: '10%', border: `1.5px dashed ${BAR.counselor}`, background: 'transparent' }
                  : { height: barHeight(ratio), background: hot ? BAR.highlight : BAR.counselor }),
              }}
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

/** Tab "Suara & wajah": suara, ekspresi wajah, momen yang menonjol, dan satu catatan di bawah. */
export default function VocalTab({ sessionId, turns, labels, evaluation }) {
  const load = useCallback(() => getObservations(sessionId), [sessionId])
  const { data, error, reload } = useRequest(load)
  const [measureKey, setMeasureKey] = useState(MEASURES[0].key)

  if (!data) {
    if (error) return <ErrorState message={`Pengamatan suara belum bisa dimuat. ${error.message}`} onRetry={reload} />
    return <p role="status" className="text-sm text-onpage-muted">Memuat pengamatan suara...</p>
  }
  const { averages, turns: observations, min_turns_for_ratio: minTurns } = data.vocal
  const byTurn = Object.fromEntries(observations.map((o) => [o.turn_no, o]))
  const measure = MEASURES.find((m) => m.key === measureKey)
  const standout = standoutTurns({ vocalRows: observations, faceTurns: data.face?.turns ?? [], turns })
  const highlights = standout.map((x) => x.turn.turn_no)
  const summary = voiceSummarySentences(observations, turns, minTurns, (n) => labelFor(labels, n))
  const span = sessionSpanMs(turns)

  return (
    <>
      <ObservationNote />
      <Card title="Suara" subtitle={span > 0 ? `Dibanding rata-rata sesi · ${formatClock(span)} durasi sesi` : 'Dibanding rata-rata sesi'} icon="graphic_eq">
        {observations.length === 0 ? (
          <EmptyNote icon="mic_off" title="Belum ada pengamatan suara">Hanya giliran yang diucapkan yang diukur.</EmptyNote>
        ) : (
          <>
            <ul className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
              {MEASURES.map((m, index) => (
                <li key={m.key} style={{ animationDelay: `${index * 70}ms` }} className={`ss-fade-up ss-lift rounded-2xl p-3 flex flex-col gap-1 ${m.tone}`}>
                  <span className="flex items-center gap-1.5 text-xs font-bold text-brand">
                    <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">{m.icon}</span>
                    {m.title}
                  </span>
                  {averages?.[m.key] == null ? (
                    <span className="text-xs text-slate-700">Butuh minimal {minTurns} giliran yang terukur.</span>
                  ) : (
                    <span className="text-lg font-bold text-ink">
                      {num(averages[m.key], m.digits)} <span className="text-[11px] font-semibold text-slate-600">{m.unit}</span>
                    </span>
                  )}
                </li>
              ))}
            </ul>

            {summary.length > 0 && (
              <div className="flex flex-col gap-1" aria-label="Ringkasan suara">
                {summary.map((sentence) => <p key={sentence} className="text-sm font-semibold text-ink">{sentence}</p>)}
              </div>
            )}

            <div className="flex flex-wrap items-start justify-between gap-2">
              <p className="text-xs text-slate-600">Tinggi batang dibanding rata-rata sesi (garis putus-putus).</p>
              <div className="flex gap-1" role="group" aria-label="Ukuran yang ditampilkan">
                {MEASURES.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    aria-pressed={m.key === measureKey}
                    onClick={() => setMeasureKey(m.key)}
                    className={`min-h-8 cursor-pointer rounded-lg px-2.5 text-xs font-semibold transition active:scale-95 ${focusRing} ${m.key === measureKey ? 'bg-brand text-white' : 'bg-brand-soft text-brand hover:bg-brand-line'}`}
                  >
                    {m.short}
                  </button>
                ))}
              </div>
            </div>
            <Timeline turns={turns} byTurn={byTurn} measure={measure} highlights={highlights} labels={labels} />
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <Legend color={BAR.counselor}>Tuturan konselor</Legend>
              <Legend color={BAR.client}>Respons klien</Legend>
              <Legend color={BAR.highlight}>Ada di Momen yang menonjol</Legend>
              <Legend color={BAR.counselor} hollow>Tidak terukur</Legend>
            </div>
          </>
        )}
      </Card>

      {data.face && <FaceSection face={data.face} turns={turns} />}
      <StandoutMoments items={standout} evaluation={evaluation} />
    </>
  )
}
