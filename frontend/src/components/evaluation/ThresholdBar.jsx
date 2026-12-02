import { useLayoutEffect, useRef, useState } from 'react'

const num = (v) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 })
// Jarak minimum (px) antar garis agar dua label 10px yang rata tengah tidak bertumpuk.
const MIN_LABEL_GAP = 72

// Warna menurut posisi terhadap acuan (Steenstra dkk., 2025, 4.3.6). Tanpa label teks penilaian.
function position(value, { cukup, baik }) {
  if (value >= baik) return { color: 'bg-green-800', text: 'mencapai atau melewati acuan baik' }
  if (value >= cukup) return { color: 'bg-green-400', text: 'mencapai acuan cukup, di bawah acuan baik' }
  return { color: 'bg-[#f5b51b]', text: 'di bawah acuan cukup' }
}

const labelClass = 'absolute -translate-x-1/2 whitespace-nowrap text-[10px] leading-[14px] font-semibold text-slate-700'

/** Batang nilai dengan dua garis acuan berlabel. value tidak boleh null (penyebut nol ditangani pemanggil). */
export default function ThresholdBar({ name, value, min, max, thresholds, unit = '', showEnds = false }) {
  const percent = (v) => Math.min(100, Math.max(0, ((v - min) / (max - min)) * 100))
  const { color, text } = position(value, thresholds)
  const format = (v) => `${num(v)}${unit}`
  const label = `${name} ${format(value)}: ${text}. Acuan cukup ${format(thresholds.cukup)}, baik ${format(thresholds.baik)}.`

  // Label di atas garisnya; bila garisnya terlalu berdekatan di lebar ini, satu label gabungan di bawah batang.
  const track = useRef(null)
  const [combined, setCombined] = useState(false)
  const low = percent(thresholds.cukup)
  const high = percent(thresholds.baik)
  useLayoutEffect(() => {
    const observer = new ResizeObserver(([entry]) => setCombined((entry.contentRect.width * (high - low)) / 100 < MIN_LABEL_GAP))
    observer.observe(track.current)
    return () => observer.disconnect()
  }, [low, high])
  const end = 'w-3 shrink-0 text-center text-[10px] font-semibold leading-[1.125rem] text-slate-700'

  return (
    <div role="img" aria-label={label} className={`flex w-full items-start gap-1.5 ${combined ? 'pb-4' : 'pt-4'}`}>
      {showEnds && <span className={end}>{format(min)}</span>}
      <div ref={track} className="relative flex-1 py-1">
        <div className="h-2.5 w-full rounded-full bg-slate-100 overflow-hidden">
          <div className={`ss-grow-x h-full rounded-full ${color}`} style={{ width: `${percent(value)}%` }} />
        </div>
        {['cukup', 'baik'].map((key) => (
          <span key={key} className="absolute top-0 h-[1.125rem] w-0.5 -translate-x-1/2 rounded-full bg-[#1e1a34]" style={{ left: `${percent(thresholds[key])}%` }}>
            {!combined && (
              <span data-label className={`${labelClass} left-1/2 bottom-full mb-0.5`}>
                {key === 'cukup' ? 'Cukup' : 'Baik'} = {format(thresholds[key])}
              </span>
            )}
          </span>
        ))}
        {combined && (
          <span data-label className={`${labelClass} top-full`} style={{ left: `${(low + high) / 2}%` }}>
            Cukup {format(thresholds.cukup)} · Baik {format(thresholds.baik)}
          </span>
        )}
      </div>
      {showEnds && <span className={end}>{format(max)}</span>}
    </div>
  )
}
