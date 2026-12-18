import { useEffect, useRef, useState } from 'react'
import { usePrinting } from '../evaluation/printContext'

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
const formatNumber = (v) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 })

/** Angka dihitung naik dari 0 saat pertama tampil. */
export default function CountUp({ value, format = formatNumber, duration = 700 }) {
  const printing = usePrinting() // PDF: langsung nilai akhir, jangan tercetak di tengah hitungan
  const [shown, setShown] = useState(() => (reducedMotion() || printing ? value : 0))
  const frame = useRef(0)
  useEffect(() => {
    if (reducedMotion() || printing) return undefined
    const start = performance.now()
    const tick = (now) => {
      // Frame pertama bisa bercap waktu sebelum `start`, sehingga tanpa batas bawah angkanya sempat negatif.
      const t = Math.min(1, Math.max(0, (now - start) / duration))
      setShown(value * (1 - (1 - t) ** 3))
      if (t < 1) frame.current = requestAnimationFrame(tick)
    }
    frame.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame.current)
  }, [value, duration, printing])
  const v = printing ? value : shown
  return format(Number.isInteger(value) ? Math.round(v) : Math.round(v * 100) / 100)
}
