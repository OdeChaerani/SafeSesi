import { useState } from 'react'

/**
 * Tooltip untuk batang grafik. `bind(judul, ...baris)` dipasang di batang (kursor, fokus, atau ketuk);
 * `tip` dirender di pembungkus `relative` di luar area gulir agar tidak terpotong.
 * Batang harus anak langsung dari elemen berposisi.
 */
export function useChartTip() {
  const [state, setState] = useState(null)
  const hide = () => setState(null)
  const bind = (title, ...lines) => {
    const show = ({ currentTarget: el }) => {
      const box = el.offsetParent
      const x = ((el.offsetLeft + el.offsetWidth / 2 - box.scrollLeft) / box.clientWidth) * 100
      setState({ x, y: el.offsetTop, title, lines })
    }
    return { onMouseEnter: show, onMouseLeave: hide, onFocus: show, onBlur: hide }
  }
  const tip = state && (
    <span
      role="tooltip"
      className="pointer-events-none absolute z-30 flex w-max max-w-[15rem] flex-col rounded-lg bg-ink px-2.5 py-1.5 text-[11px] text-white shadow-lg"
      // Geser sebanding posisi supaya tooltip di tepi kiri/kanan tidak keluar grafik.
      style={{ left: `${state.x}%`, top: state.y - 6, transform: `translate(-${Math.min(100, Math.max(0, state.x))}%, -100%)` }}
    >
      <span className="font-bold">{state.title}</span>
      {state.lines.filter(Boolean).map((line) => <span key={line}>{line}</span>)}
    </span>
  )
  return { bind, tip }
}
