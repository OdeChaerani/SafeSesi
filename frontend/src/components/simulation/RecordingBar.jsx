import { useEffect, useRef } from 'react'
import Tooltip from '../ui/Tooltip'

const BARS = 80
const FRAME_MS = 40 // satu batang baru tiap 40 ms; gambar bergeser ke kiri

// Pengganti kotak teks saat merekam (ukurannya sama): tombol batal dan gelombang suara berjalan.
export default function RecordingBar({ getLevel, onCancel }) {
  const barsRef = useRef([])

  useEffect(() => {
    const history = new Array(BARS).fill(0)
    const id = setInterval(() => {
      history.push(Math.min(1, Math.sqrt(getLevel()) * 2.5)) // RMS ucapan biasa ~0,02-0,15; akar agar suara pelan tetap terlihat
      history.shift()
      barsRef.current.forEach((el, i) => {
        if (el) el.style.height = `${Math.max(2, history[i] * 28)}px`
      })
    }, FRAME_MS)
    return () => clearInterval(id)
  }, [getLevel])

  return (
    <div className="flex-1 min-w-0 h-11 flex items-center gap-2 bg-white border border-accent rounded-full pl-1.5 pr-4">
      <Tooltip text="Batalkan rekaman" decorative focusable={false}><button
        type="button"
        onClick={onCancel}
        aria-label="Batalkan rekaman"
        className="h-8 w-8 shrink-0 rounded-full bg-white border border-slate-200 text-ink flex items-center justify-center cursor-pointer hover:bg-slate-100"
      >
        <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">close</span>
      </button></Tooltip>
      <div className="flex-1 min-w-0 h-8 flex items-center justify-between gap-px" role="status" aria-label="Merekam">
        {Array.from({ length: BARS }, (_, i) => (
          <span key={i} ref={(el) => { barsRef.current[i] = el }} className="w-[2px] rounded-full bg-slate-400" style={{ height: 2 }} />
        ))}
      </div>
    </div>
  )
}
