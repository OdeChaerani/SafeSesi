import { useContext } from 'react'
import { formatClock } from '../../utils/format'
import {
  EXPRESSION_COLOR as COLOR, capitalize, expressionShares, faceSegments, sessionSpanMs, summarySentence, swimlane, visiblePercent,
} from '../../utils/observationView'
import { labelFor } from '../../utils/turnLabels'
import { EvidenceContext } from './evidenceContext'
import { LABEL_OF } from '../../services/face/labels'
import Card from './Card'
import { EmptyState } from '../ui/SectionState'
import { useChartTip } from './useChartTip'
import Tooltip from '../ui/Tooltip'

function Dot({ color, size = 'h-2.5 w-2.5' }) {
  return <span className={`${size} inline-block rounded-full align-middle`} style={{ background: color }} aria-hidden="true" />
}

// --- Tampilan utama ---------------------------------------------------------------------------------------

const LANE_H = 26 // px per jalur
const BAR_H = 14
// Arsir abu-abu tipis untuk rentang saat wajah kurang terlihat atau data tidak layak.
const HATCH = 'repeating-linear-gradient(135deg, rgba(100,116,139,0.38) 0 2px, transparent 2px 6px)'

/**
 * Grafik jalur: satu baris per kelas ekspresi yang muncul (urutan tetap, tidak bermakna), batang per segmen,
 * tanpa garis penyambung antarbaris. Garis vertikal tipis menandai awal tiap giliran konselor.
 */
function Swimlane({ segments, turns, span, shares }) {
  const { labels } = useContext(EvidenceContext)
  const { bind, tip } = useChartTip()
  const { lanes, bars, gaps, markers } = swimlane(segments, turns)
  if (lanes.length === 0) return null
  const total = Math.max(1, span)
  const percentOf = Object.fromEntries(shares.map((x) => [x.expression, x.percent]))
  const at = (ms) => (Math.min(Math.max(ms, 0), total) / total) * 100
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(total * f))
  const summary = segments.map((s) => `${s.expression ? LABEL_OF[s.expression] : 'wajah kurang terlihat'} ${formatClock(s.startMs)}-${formatClock(s.endMs)}`).join(', ')
  return (
    <div role="group" aria-label="Alur ekspresi wajah per kelas">
      <p className="sr-only">Alur ekspresi wajah: {summary}</p>
      <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-x-2">
        <div className="flex flex-col" aria-hidden="true">
          {lanes.map((e) => (
            <span key={e} data-lane={e} style={{ height: LANE_H }} className="flex items-center gap-1.5 whitespace-nowrap text-[11px] text-slate-700">
              <Dot color={COLOR[e]} />
              {capitalize(LABEL_OF[e])}
              {percentOf[e] != null && <span className="text-[10px] tabular-nums text-slate-500">{percentOf[e]}%</span>}
            </span>
          ))}
        </div>
        <div className="relative" style={{ height: lanes.length * LANE_H }}>
          {tip}
          {ticks.map((t, i) => <span key={i} className="absolute inset-y-0 w-px bg-slate-200" style={{ left: `${at(t)}%` }} aria-hidden="true" />)}
          {lanes.map((e, i) => <span key={e} className="absolute inset-x-0 border-t border-slate-100" style={{ top: i * LANE_H }} aria-hidden="true" />)}
          {gaps.map((g, i) => (
            <span
              key={i}
              data-gap=""
              {...bind('Wajah kurang terlihat', `${formatClock(g.startMs)}–${formatClock(g.endMs)}`)}
              className="absolute inset-y-0"
              style={{ left: `${at(g.startMs)}%`, width: `${at(g.endMs) - at(g.startMs)}%`, minWidth: 3, backgroundImage: HATCH }}
              aria-hidden="true"
            />
          ))}
          {bars.map((b, i) => (
            <span
              key={i}
              data-bar={b.expression}
              {...bind(
                `Tampak ${LABEL_OF[b.expression]}`,
                `${formatClock(b.startMs)}–${formatClock(b.endMs)} (${Math.round((b.endMs - b.startMs) / 1000)} detik)`,
                'Perkiraan tampilan wajah, bukan emosi yang dirasakan',
              )}
              className="ss-grow-x absolute z-10 rounded hover:brightness-110"
              style={{ animationDelay: `${Math.min(i * 90, 450)}ms`, left: `${at(b.startMs)}%`, width: `${at(b.endMs) - at(b.startMs)}%`, minWidth: 4, top: lanes.indexOf(b.expression) * LANE_H + (LANE_H - BAR_H) / 2, height: BAR_H, background: COLOR[b.expression] }}
              aria-hidden="true"
            />
          ))}
          {markers.map((m) => {
            const x = at(m.startMs)
            const align = x < 25 ? 'left-0' : x > 75 ? 'right-0' : 'left-1/2 -translate-x-1/2'
            const text = `${labelFor(labels, m.turn_no)} · ${formatClock(m.startMs)}–${formatClock(m.endMs)}`
            return (
              <button key={m.turn_no} type="button" data-marker={m.turn_no} aria-label={`Awal giliran ${text}`} className="group absolute inset-y-0 z-20 w-2 -translate-x-1/2 cursor-default outline-none" style={{ left: `${x}%` }}>
                <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-brand/25 group-hover:bg-brand group-focus-visible:bg-brand" />
                <span role="tooltip" className={`pointer-events-none absolute bottom-full z-30 mb-1 hidden whitespace-nowrap rounded-md bg-ink px-2 py-1 text-[11px] font-semibold text-white shadow group-hover:block group-focus-visible:block ${align}`}>{text}</span>
              </button>
            )
          })}
        </div>
        <span aria-hidden="true" />
        <div className="mt-1 flex justify-between text-[11px] tabular-nums text-slate-600" aria-hidden="true">
          {ticks.map((t) => <span key={t}>{formatClock(t)}</span>)}
        </div>
      </div>
      <div className="mt-2 flex flex-col gap-1 text-[11px] text-slate-600">
        {gaps.length > 0 && (
          <p className="flex items-center gap-1.5"><span className="inline-block h-3 w-5 rounded-sm border border-slate-300" style={{ backgroundImage: HATCH }} aria-hidden="true" />Arsir: wajah kurang terlihat</p>
        )}
        {markers.length > 0 && (
          <p className="flex items-center gap-1.5"><span className="inline-block h-3 w-px bg-brand/60" aria-hidden="true" />Garis tipis: awal giliran</p>
        )}
      </div>
    </div>
  )
}

/** Pengamatan ekspresi wajah, disajikan sebagai ringkasan; angka dan rincian ada di "Detail teknis". Terpisah dari skor MITI. */
export default function FaceSection({ face, turns }) {
  const span = sessionSpanMs(turns)
  const segments = faceSegments(face.turns, span)
  const shares = expressionShares(face.turns)
  const sentence = summarySentence(shares)
  const visible = visiblePercent(face)

  let empty = null
  if (face.camera_consent === false) empty = { icon: 'videocam_off', text: 'Kamera tidak digunakan pada sesi ini, jadi ekspresi wajah tidak diamati.' }
  else if (face.frames_total === 0) empty = { icon: 'face', text: 'Belum ada pengamatan wajah untuk sesi ini.' }
  else if (!sentence) empty = { icon: 'visibility_off', text: 'Wajah kurang terlihat di kamera, jadi ekspresi belum bisa diringkas.' }

  return (
    <Card
      title="Ekspresi wajah"
      subtitle="Perkiraan tampilan wajah"
      icon="mood"
      tone="bg-pink-soft"
      action={
        !empty && visible != null && (
          <Tooltip
            text="Porsi ekspresi dihitung dari bagian yang terlihat saja."
            align="right"
            className="inline-flex items-center gap-1 rounded-full bg-brand-soft px-2.5 py-1 text-[11px] font-semibold text-brand"
          >
            <span className="material-symbols-outlined !text-[14px]" aria-hidden="true">visibility</span>
            Wajah terlihat {visible}%
          </Tooltip>
        )
      }
    >
      {empty ? (
        <EmptyState plain titleAs="h3" icon={empty.icon} title="Tidak ada pengamatan wajah">{empty.text}</EmptyState>
      ) : (
        <>
          <p className="text-sm font-semibold text-ink">{sentence}</p>
          <Swimlane segments={segments} turns={turns} span={span} shares={shares} />
        </>
      )}
    </Card>
  )
}
