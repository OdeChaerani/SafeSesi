import { useEffect, useRef, useState } from 'react'

const BARS = 28
const FRAME_MS = 40 // satu batang baru tiap 40 ms; gambar bergeser ke kiri

const clock = (secs) => `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`

// Indikator merekam di atas tombol mikrofon (production): label, gelombang suara, dan lama rekaman. Tanpa kartu.
// frozen = rekaman sudah selesai (sedang diproses): lama rekaman berhenti di angka terakhir.
export default function ListeningPanel({ label, getLevel, frozen = false }) {
  const barsRef = useRef([])
  const [secs, setSecs] = useState(0)

  useEffect(() => {
    const history = new Array(BARS).fill(0)
    const wave = setInterval(() => {
      history.push(Math.min(1, Math.sqrt(getLevel()) * 2.5)) // akar agar suara pelan tetap terlihat
      history.shift()
      barsRef.current.forEach((el, i) => {
        if (el) el.style.height = `${Math.max(4, history[i] * 40)}px`
      })
    }, FRAME_MS)
    return () => clearInterval(wave)
  }, [getLevel])

  useEffect(() => {
    if (frozen) return undefined
    const startedAt = performance.now()
    const timer = setInterval(() => setSecs(Math.floor((performance.now() - startedAt) / 1000)), 250)
    return () => clearInterval(timer)
  }, [frozen])

  return (
    <div className="flex w-72 max-w-full flex-col items-center gap-1.5 drop-shadow-md">
      <p aria-live="polite" className="text-base font-bold font-display text-white">{label}</p>
      <div className="flex h-10 items-center gap-1" role="status" aria-label="Merekam">
        {Array.from({ length: BARS }, (_, i) => (
          <span key={i} ref={(el) => { barsRef.current[i] = el }} className="w-1 rounded-full bg-accent" style={{ height: 4 }} />
        ))}
      </div>
      <p className="text-xs tabular-nums text-white" aria-label="Lama rekaman">{clock(secs)}</p>
    </div>
  )
}
