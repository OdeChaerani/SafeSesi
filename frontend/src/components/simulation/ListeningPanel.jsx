import { useEffect, useRef, useState } from 'react'

const BARS = 28
const FRAME_MS = 40 // satu batang baru tiap 40 ms; gambar bergeser ke kiri

const clock = (secs) => `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`

// Indikator merekam di atas tombol mikrofon (production): label, gelombang suara, dan lama rekaman. Tanpa kartu.
export default function ListeningPanel({ label, getLevel }) {
  const barsRef = useRef([])
  const [secs, setSecs] = useState(0)

  useEffect(() => {
    const history = new Array(BARS).fill(0)
    const wave = setInterval(() => {
      history.push(Math.min(1, Math.sqrt(getLevel()) * 2.5)) // akar agar suara pelan tetap terlihat
      history.shift()
      barsRef.current.forEach((el, i) => {
        if (el) el.style.transform = `scaleY(${Math.max(0.1, history[i])})` // transform, bukan height: tanpa layout ulang tiap 40 ms
      })
    }, FRAME_MS)
    return () => clearInterval(wave)
  }, [getLevel])

  useEffect(() => {
    const startedAt = performance.now()
    const timer = setInterval(() => setSecs(Math.floor((performance.now() - startedAt) / 1000)), 250)
    return () => clearInterval(timer)
  }, [])

  return (
    <div className="flex w-72 max-w-full flex-col items-center gap-1.5">
      <p aria-live="polite" className="text-base font-bold font-display text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.6)]">{label}</p>
      <div className="flex h-10 items-center gap-1" role="status" aria-label="Merekam">
        {Array.from({ length: BARS }, (_, i) => (
          <span key={i} ref={(el) => { barsRef.current[i] = el }} className="h-10 w-1 rounded-full bg-accent" style={{ transform: 'scaleY(0.1)' }} />
        ))}
      </div>
      <p className="text-xs tabular-nums text-white [text-shadow:0_1px_3px_rgb(0_0_0/0.6)]" aria-label="Lama rekaman">{clock(secs)}</p>
    </div>
  )
}
