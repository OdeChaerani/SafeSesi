import { useEffect, useState } from 'react'
import TopBar from '../layout/TopBar'

export default function SimulationHeader({
  scenarioTitle = 'Menghadapi kewalahan oleh kesibukan',
  category = 'Latihan Kelas',
  elapsedSeconds,
  onExitSession,
  isEnding = false,
  ended = false, // sesi sudah ditutup server
}) {
  const [internalSeconds, setInternalSeconds] = useState(0)

  useEffect(() => {
    if (elapsedSeconds !== undefined) return
    const timer = setInterval(() => {
      setInternalSeconds((prev) => prev + 1)
    }, 1000)
    return () => clearInterval(timer)
  }, [elapsedSeconds])

  const seconds = elapsedSeconds !== undefined ? elapsedSeconds : internalSeconds

  const formatTimer = (totalSeconds) => {
    const mins = String(Math.floor(totalSeconds / 60)).padStart(2, '0')
    const secs = String(totalSeconds % 60).padStart(2, '0')
    return `${mins}:${secs}`
  }

  return (
    <TopBar
      className="relative w-full shrink-0"
      after={
        <>
          <div className="h-5 w-px bg-white/20 hidden sm:block" />
          <div className="flex min-w-0 items-center gap-2">
            <span className="text-xs md:text-sm text-white font-semibold truncate max-w-[200px] sm:max-w-xs md:max-w-md">
              {scenarioTitle}
            </span>
            <span className="hidden md:inline bg-brand-soft text-brand text-[10px] font-semibold px-2.5 py-0.5 rounded-full tracking-wide uppercase shrink-0">
              {category}
            </span>
          </div>
        </>
      }
    >
      {/* Timer Sesi Aktif */}
      <div data-tour="sim-waktu" className="flex items-center gap-2 bg-white/10 px-3 h-9 rounded-full">
        <span className="relative flex h-2 w-2">
          {!ended && <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-emerald-500 opacity-75" />}
          <span className={`relative inline-flex rounded-full h-2 w-2 ${ended ? 'bg-slate-400' : 'bg-emerald-400'}`} />
        </span>
        <div className="flex items-center gap-1.5">
          <span className={`text-[10px] font-bold tracking-wide uppercase ${ended ? 'text-slate-300' : 'text-emerald-300'}`}>
            {ended ? 'Sesi Berakhir' : 'Sesi Aktif'}
          </span>
          <span className="text-xs font-bold tracking-wider tabular-nums text-white">
            {formatTimer(seconds)}
          </span>
        </div>
      </div>

      {/* Tombol Akhiri Sesi */}
      <button
        data-tour="sim-akhiri"
        type="button"
        onClick={onExitSession}
        disabled={isEnding || ended}
        className="disabled:opacity-50 disabled:cursor-wait flex items-center gap-1.5 px-4 h-9 rounded-full bg-red-50 hover:bg-red-100 text-red-600 transition-colors text-xs font-bold cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white"
      >
        <span className="material-symbols-outlined text-[16px]">logout</span>
        <span>{isEnding ? 'Mengakhiri…' : 'Akhiri sesi'}</span>
      </button>
    </TopBar>
  )
}
