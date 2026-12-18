import { useCallback, useState } from 'react'
import { useRequest } from '../../hooks/useRequest'
import { getObservations } from '../../services/sessions'
import { VOICE_MEASURES, voiceValue } from '../../utils/observationView'
import { formatClock } from '../../utils/format'
import { labelFor } from '../../utils/turnLabels'
import { EmptyState, ErrorState } from '../ui/SectionState'
import Card from './Card'
import FaceSection from './FaceSection'
import ObservationNote from './ObservationNote'
import { usePrinting } from '../../context/printContext'
import { useChartTip } from './useChartTip'

// Variabel CSS (styles/index.css) agar batang konselor yang gelap tidak tenggelam di mode gelap.
const BAR = { counselor: 'var(--bar-counselor)', client: 'var(--bar-client)' }
const focusRing = 'focus-visible:ring-2 focus-visible:ring-accent outline-none'

function Legend({ color, children, hollow }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-[11px] text-slate-700">
      <span className="h-2.5 w-2.5 rounded-full" style={hollow ? { border: `1.5px dashed ${color}` } : { background: color }} aria-hidden="true" />
      {children}
    </span>
  )
}

/** Satu batang per giliran; tingginya sebanding nilai terukur (terbesar di sesi = penuh). Klik membuka transkrip. */
function Timeline({ turns, byTurn, measure, labels, onOpenTurn }) {
  const { bind, tip } = useChartTip()
  const max = Math.max(0, ...Object.values(byTurn).map((o) => (voiceValue(o, measure) ? o[measure.key] : 0)))
  return (
    <div className="relative">
      {tip}
      <div className="relative grid items-end gap-[3px] overflow-x-auto rounded-xl bg-surface-container-low px-3 pb-2 pt-3" style={{ gridTemplateColumns: `repeat(${turns.length}, minmax(24px, 1fr))` }}>
        {turns.map((turn, index) => {
          const delay = { animationDelay: `${Math.min(index * 25, 500)}ms` }
          const label = labelFor(labels, turn.turn_no)
          const heading = `${label} · ${formatClock(turn.start_ms ?? 0)}`
          if (turn.speaker !== 'counselor') {
            return (
              <span key={turn.turn_no} {...bind(heading, 'Respons klien', 'Suara klien tidak diukur')} className="flex flex-col items-center gap-1" aria-hidden="true">
                <span className="flex h-28 w-full items-end justify-center">
                  <span className="ss-grow-y w-full max-w-[22px] rounded-full" style={{ height: '28%', background: BAR.client, ...delay }} />
                </span>
                <span className="text-[10px]">&nbsp;</span>
              </span>
            )
          }
          const value = voiceValue(byTurn[turn.turn_no], measure)
          const values = VOICE_MEASURES.map((m) => `${m.label}: ${voiceValue(byTurn[turn.turn_no], m) ?? 'tidak terukur'}`)
          return (
            <button
              key={turn.turn_no}
              type="button"
              onClick={(e) => onOpenTurn(turn.turn_no, e.currentTarget)}
              aria-label={`Buka giliran ${label} di transkrip. ${values.join(', ')}`}
              {...bind(heading, ...values, 'Klik untuk buka transkrip')}
              className={`group flex flex-col items-center gap-1 rounded-lg cursor-pointer ${focusRing}`}
            >
              <span className="flex h-28 w-full items-end justify-center">
                <span
                  className="ss-grow-y w-full max-w-[22px] rounded-full transition-[filter] duration-150 group-hover:brightness-125"
                  style={{
                    ...delay,
                    ...(value
                      ? { height: `${Math.max(10, (byTurn[turn.turn_no][measure.key] / max) * 100)}%`, background: BAR.counselor }
                      : { height: '10%', border: `1.5px dashed ${BAR.counselor}` }),
                  }}
                />
              </span>
              <span className="text-[10px] font-bold text-brand group-hover:underline">{label}</span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Tab "Suara & wajah": grafik suara per giliran dan ekspresi wajah, dengan satu catatan di atas. */
export default function VocalTab({ sessionId, turns, labels, onOpenTurn }) {
  const load = useCallback(() => getObservations(sessionId), [sessionId])
  const { data, error, reload } = useRequest(load)
  const [measureKey, setMeasureKey] = useState(VOICE_MEASURES[0].key)
  const printing = usePrinting() // PDF: grafik suara tidak ikut, hanya ekspresi wajah

  if (!data) {
    if (error) return <ErrorState message={`Pengamatan suara belum bisa dimuat. ${error.message}`} onRetry={reload} plain compact />
    // Tinggi minimum: halaman tidak boleh menciut sesaat saat tab dibuka (posisi gulir terpotong, lalu melompat saat data tiba).
    return (
      <div role="status" className="flex min-h-[70vh] flex-col gap-3">
        <span className="sr-only">Memuat pengamatan suara</span>
        <span className="ss-skeleton block h-40 rounded-2xl" />
        <span className="ss-skeleton block h-56 rounded-2xl" />
      </div>
    )
  }
  const byTurn = Object.fromEntries(data.vocal.turns.map((o) => [o.turn_no, o]))
  const measure = VOICE_MEASURES.find((m) => m.key === measureKey)

  return (
    <>
      <ObservationNote />
      {!printing && <Card title="Suara" subtitle="Hasil ukur per giliran" icon="graphic_eq">
        {data.vocal.turns.length === 0 ? (
          <EmptyState plain titleAs="h3" icon="mic_off" title="Belum ada pengamatan suara">Hanya giliran yang diucapkan yang diukur.</EmptyState>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs text-slate-600">{measure.label} ({measure.unit}). Ketuk batang untuk membuka transkrip.</p>
              <div className="flex gap-1" role="group" aria-label="Ukuran yang ditampilkan">
                {VOICE_MEASURES.map((m) => (
                  <button
                    key={m.key}
                    type="button"
                    aria-pressed={m.key === measureKey}
                    onClick={() => setMeasureKey(m.key)}
                    className={`min-h-8 cursor-pointer rounded-lg px-2.5 text-xs font-semibold transition active:scale-95 ${focusRing} ${m.key === measureKey ? 'bg-brand text-white' : 'bg-brand-soft text-brand hover:bg-brand-line'}`}
                  >
                    {m.label}
                  </button>
                ))}
              </div>
            </div>
            <Timeline turns={turns} byTurn={byTurn} measure={measure} labels={labels} onOpenTurn={onOpenTurn} />
            <div className="flex flex-wrap gap-x-4 gap-y-1">
              <Legend color={BAR.counselor}>Tuturan konselor</Legend>
              <Legend color={BAR.client}>Respons klien</Legend>
              <Legend color={BAR.counselor} hollow>Tidak terukur</Legend>
            </div>
          </>
        )}
      </Card>}

      {data.face && <FaceSection face={data.face} turns={turns} />}
    </>
  )
}
