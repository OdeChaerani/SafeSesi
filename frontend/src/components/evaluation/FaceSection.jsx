import { useContext } from 'react'
import { formatClock } from '../../utils/format'
import {
  EXPRESSION_COLOR as COLOR, expressionShares, faceSegments, sessionSpanMs, summarySentence, swimlane, visiblePercent,
} from '../../utils/observationView'
import { labelFor } from '../../utils/turnLabels'
import { EvidenceContext } from './evidenceContext'
import { LABEL_OF } from '../../services/face/labels'
import SectionHeader from './SectionHeader'

const card = 'bg-white rounded-xl p-4 shadow-xs border border-slate-100 flex flex-col gap-2'
const DISCLAIMER = 'Ini perkiraan tampilan wajah, bukan emosi yang dirasakan.'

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
function Swimlane({ segments, turns, span }) {
  const { labels } = useContext(EvidenceContext)
  const { lanes, bars, gaps, markers } = swimlane(segments, turns)
  if (lanes.length === 0) return null
  const total = Math.max(1, span)
  const at = (ms) => (Math.min(Math.max(ms, 0), total) / total) * 100
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => Math.round(total * f))
  const summary = segments.map((s) => `${s.expression ? LABEL_OF[s.expression] : 'wajah kurang terlihat'} ${formatClock(s.startMs)}-${formatClock(s.endMs)}`).join(', ')
  return (
    <div role="group" aria-label="Alur ekspresi wajah per kelas">
      <p className="sr-only">Alur ekspresi wajah: {summary}</p>
      <div className="grid grid-cols-[4.25rem_minmax(0,1fr)] gap-x-2">
        <div className="flex flex-col" aria-hidden="true">
          {lanes.map((e) => (
            <span key={e} data-lane={e} style={{ height: LANE_H }} className="flex items-center gap-1.5 whitespace-nowrap text-[11px] text-slate-700">
              <Dot color={COLOR[e]} />
              {LABEL_OF[e]}
            </span>
          ))}
        </div>
        <div className="relative" style={{ height: lanes.length * LANE_H }}>
          {ticks.map((t, i) => <span key={i} className="absolute inset-y-0 w-px bg-slate-200" style={{ left: `${at(t)}%` }} aria-hidden="true" />)}
          {lanes.map((e, i) => <span key={e} className="absolute inset-x-0 border-t border-slate-100" style={{ top: i * LANE_H }} aria-hidden="true" />)}
          {gaps.map((g, i) => (
            <span
              key={i}
              data-gap=""
              className="absolute inset-y-0"
              style={{ left: `${at(g.startMs)}%`, width: `${at(g.endMs) - at(g.startMs)}%`, minWidth: 3, backgroundImage: HATCH }}
              aria-hidden="true"
            />
          ))}
          {bars.map((b, i) => (
            <span
              key={i}
              data-bar={b.expression}
              title={`${LABEL_OF[b.expression]} ${formatClock(b.startMs)}–${formatClock(b.endMs)}`}
              className="absolute rounded"
              style={{ left: `${at(b.startMs)}%`, width: `${at(b.endMs) - at(b.startMs)}%`, minWidth: 4, top: lanes.indexOf(b.expression) * LANE_H + (LANE_H - BAR_H) / 2, height: BAR_H, background: COLOR[b.expression] }}
              aria-hidden="true"
            />
          ))}
          {markers.map((m) => {
            const x = at(m.startMs)
            const align = x < 25 ? 'left-0' : x > 75 ? 'right-0' : 'left-1/2 -translate-x-1/2'
            const text = `${labelFor(labels, m.turn_no)} · ${formatClock(m.startMs)}–${formatClock(m.endMs)}`
            return (
              <button key={m.turn_no} type="button" data-marker={m.turn_no} aria-label={`Awal giliran ${text}`} className="group absolute inset-y-0 z-20 w-2 -translate-x-1/2 cursor-default outline-none" style={{ left: `${x}%` }}>
                <span className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2 bg-[#352f55]/25 group-hover:bg-[#352f55] group-focus-visible:bg-[#352f55]" />
                <span role="tooltip" className={`pointer-events-none absolute bottom-full z-30 mb-1 hidden whitespace-nowrap rounded-md bg-[#1e1a34] px-2 py-1 text-[11px] font-semibold text-white shadow group-hover:block group-focus-visible:block ${align}`}>{text}</span>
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
          <p className="flex items-center gap-1.5"><span className="inline-block h-3 w-5 rounded-sm border border-slate-300" style={{ backgroundImage: HATCH }} aria-hidden="true" />Arsir abu-abu: wajah kurang terlihat atau data tidak layak</p>
        )}
        {markers.length > 0 && (
          <p className="flex items-center gap-1.5"><span className="inline-block h-3 w-px bg-[#352f55]/60" aria-hidden="true" />Garis tipis: awal giliranmu (arahkan kursor atau fokus untuk melihat nomor dan waktunya)</p>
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

  let lead
  if (face.camera_consent === false) lead = 'Kamera tidak digunakan pada sesi ini, jadi ekspresi wajahmu tidak diamati.'
  else if (face.frames_total === 0) lead = 'Belum ada pengamatan wajah untuk sesi ini.'
  else if (!sentence) lead = 'Wajahmu kurang terlihat di kamera, jadi ekspresimu belum bisa diringkas.'
  else lead = sentence

  return (
    <>
      <SectionHeader number="02" kicker="Alur ekspresi" title="Ekspresi wajahmu" chip="Perkiraan tampilan wajah" dot="#352f55" />
      <section className={`${card} gap-3`}>
        <p className="text-sm font-semibold text-[#1e1a34]">{lead}</p>
        {shares.length > 0 && (
          <ul aria-label="Porsi ekspresi" className="flex flex-wrap gap-x-4 gap-y-1">
            {shares.map((x) => (
              <li key={x.expression} className="inline-flex items-center gap-1.5 text-xs text-slate-700">
                <Dot color={COLOR[x.expression]} />
                {LABEL_OF[x.expression]} <b>{x.percent}%</b>
              </li>
            ))}
          </ul>
        )}
        {visible != null && (
          <p className="text-[11px] text-slate-600">
            Wajahmu terlihat di {visible}% sesi. Porsi di atas dihitung dari bagian yang terlihat saja.
          </p>
        )}
        <Swimlane segments={segments} turns={turns} span={span} />
        <p className="text-[11px] text-slate-600">{DISCLAIMER} Bahan refleksi, tidak memengaruhi skor MITI.</p>
      </section>
    </>
  )
}
