import { useEffect, useState } from 'react'
import TopBar from '../layout/TopBar'

export default function SimulationHeader({
  scenarioTitle = 'Menghadapi kewalahan oleh kesibukan',
  category = 'Latihan Kelas',
  sessionLabel,
  elapsedSeconds,
  onExitSession,
  isEnding = false,
  ended = false, // sesi sudah ditutup server
  endHint = false, // percakapan tampak menuju akhir: sorot tombol dan tampilkan saran
  onDismissEndHint,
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
            {sessionLabel && <span className="hidden md:inline text-[11px] text-white/80 font-semibold shrink-0">{sessionLabel}</span>}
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
      <div className="relative">
        <button
          data-tour="sim-akhiri"
          type="button"
          onClick={onExitSession}
          disabled={isEnding || ended}
          className={`disabled:opacity-50 disabled:cursor-wait flex items-center gap-1.5 px-4 h-9 rounded-full bg-red-50 hover:bg-red-100 text-red-600 transition-colors text-xs font-bold cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-white ${endHint ? 'ring-2 ring-red-300 motion-safe:animate-pulse' : ''}`}
        >
          <span className="material-symbols-outlined text-[16px]">logout</span>
          <span>{isEnding ? 'Mengakhiri…' : 'Akhiri sesi'}</span>
        </button>
        {endHint && !isEnding && !ended && (
          <div role="status" className="absolute right-0 top-full z-50 mt-3 w-72 rounded-2xl bg-white p-4 text-slate-700 shadow-lg ring-1 ring-slate-200">
            <span className="absolute -top-1.5 right-8 h-3 w-3 rotate-45 bg-white ring-1 ring-slate-200 [clip-path:polygon(0_0,100%_0,0_100%)]" aria-hidden="true" />
            <p className="text-xs font-bold text-ink">Percakapan ini sepertinya sudah menuju akhir.</p>
            <p className="mt-1 text-xs leading-relaxed">Jika dirasa cukup, sesi dapat diakhiri sekarang untuk melihat hasil evaluasi.</p>
            <div className="mt-3 flex justify-end gap-2">
              <button type="button" onClick={onDismissEndHint} className="h-8 cursor-pointer rounded-full px-3 text-xs font-semibold text-slate-600 hover:bg-slate-100">
                Lanjutkan
              </button>
              <button
                type="button"
                onClick={() => {
                  onDismissEndHint?.()
                  onExitSession?.()
                }}
                className="h-8 cursor-pointer rounded-full bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-700"
              >
                Akhiri sesi
              </button>
            </div>
          </div>
        )}
      </div>
    </TopBar>
  )
}
