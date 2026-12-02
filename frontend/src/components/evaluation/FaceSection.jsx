import { formatClock } from '../../utils/format'
import { DISPLAY_ORDER, LABEL_OF } from '../../services/face/labels'
import { TurnChips } from './Evidence'

const num = (v, digits = 2) => v.toLocaleString('id-ID', { maximumFractionDigits: digits })
const REASONS = { no_face: 'wajah tidak terdeteksi', low_confidence: 'deteksi wajah kurang yakin', face_too_small: 'wajah terlalu kecil di frame' }
const card = 'bg-white rounded-xl p-4 shadow-xs border border-slate-100 flex flex-col gap-2'

function TurnRow({ row, turn }) {
  const mine = row.speaker === 'counselor'
  const when = `${mine ? 'Saat kamu berbicara' : 'Saat kamu mendengarkan klien'} (${formatClock(row.start_ms)})`
  const reasons = Object.entries(row.unusable_reasons).map(([k, n]) => `${REASONS[k]} ${n}×`).join(', ')
  return (
    <li className={card}>
      <div className="flex flex-wrap items-center gap-2">
        <TurnChips turnNos={[row.turn_no]} />
        <span className="text-xs font-semibold text-[#1e1a34]">{when}</span>
      </div>
      {turn && <p className="text-xs italic text-slate-700 line-clamp-2" title={turn.content}>“{turn.content}”</p>}
      {row.enough ? (
        <>
          <p className="text-sm text-[#1e1a34]">
            Model memperkirakan tampilan wajah menyerupai ekspresi <b>{LABEL_OF[row.expression]}</b> (skor rata-rata {num(row.score)} dari {row.usable_frames} frame layak).
          </p>
          <p className="text-[11px] text-slate-600">
            Per frame: {DISPLAY_ORDER.filter((e) => row.frame_expressions[e]).map((e) => `${LABEL_OF[e]} ${row.frame_expressions[e]}`).join(', ')}. Tinjau bersama konteks percakapan.
          </p>
        </>
      ) : (
        <p className="text-xs text-slate-700">
          Data tidak cukup: hanya {row.usable_frames} dari {row.frames} frame yang layak{reasons && ` (${reasons})`}.
        </p>
      )}
      {row.multiple_faces && <p className="text-[11px] text-amber-800">Ada lebih dari satu wajah di frame pada bagian ini; yang terbesar yang dianalisis.</p>}
    </li>
  )
}

/** Pengamatan ekspresi wajah per giliran (prediksi model, bukan kepastian emosi; terpisah dari skor MITI). */
export default function FaceSection({ face, turns }) {
  const turnByNo = Object.fromEntries(turns.map((t) => [t.turn_no, t]))
  let summary
  if (face.camera_consent === false) summary = 'Kamera tidak digunakan pada sesi ini, jadi ekspresi wajah tidak diamati.'
  else if (face.frames_total === 0) summary = 'Belum ada pengamatan wajah untuk sesi ini.'
  else {
    summary = `${face.frames_total} frame dianalisis, ${num(face.unusable_fraction * 100, 0)}% di antaranya tidak layak (wajah tidak terlihat, kurang yakin, atau terlalu kecil).`
  }
  return (
    <>
      <section className={card}>
        <div>
          <h2 className="text-sm font-bold text-[#1e1a34]">Ekspresi wajahmu</h2>
          <p className="text-[11px] text-slate-600">Bahan refleksi, tidak memengaruhi skor MITI.</p>
        </div>
        <p className="text-xs text-slate-700">{summary}</p>
        <p className="text-[11px] text-slate-600">
          Ini prediksi tampilan wajah oleh model, bukan kepastian emosi, dan tidak menilai empati atau kualitas konselingmu. Model bisa keliru, terutama pada label marah atau jijik.
        </p>
      </section>
      {face.turns.length > 0 && (
        <ol className="flex flex-col gap-3">
          {face.turns.map((row) => <TurnRow key={row.turn_no} row={row} turn={turnByNo[row.turn_no]} />)}
        </ol>
      )}
    </>
  )
}
