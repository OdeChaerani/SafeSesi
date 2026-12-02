import { formatClock } from '../../utils/format'

/** Penanda satu giliran: label K01/C01, nama, menit:detik, dan "diketik". */
export default function TurnMeta({ turn, label, name }) {
  return (
    <span className="flex flex-wrap items-baseline gap-x-1.5 text-[10px] text-slate-600">
      <b className="text-[#352f55]">{label}</b>
      <span className="font-semibold">{name}</span>
      {/* 0 = waktu tidak tercatat (data lama), jadi tidak ditampilkan. */}
      {turn.start_ms > 0 && <span>· {formatClock(turn.start_ms)}</span>}
      {turn.input_mode === 'text' && <span>· diketik</span>}
    </span>
  )
}
