import { useState } from 'react'
import { Link } from 'react-router-dom'

/** Sapaan beranda, tanggal hari ini, dan pintasan panduan. */
export default function WelcomeBanner({ userName, subtitle = 'Pilih latihan, ngobrol dengan klien virtual, lalu lihat umpan baliknya.' }) {
  const [today] = useState(() => new Date())
  const part = (options) => today.toLocaleDateString('id-ID', options)
  return (
    <div className="flex flex-col md:flex-row md:items-end justify-between gap-3">
      {/* Sambutan Personal */}
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl md:text-3xl text-ink font-display tracking-tight font-bold">
          {userName ? `Halo, ${userName}` : 'Halo'}
        </h1>
        <p className="text-sm text-slate-600 max-w-xl leading-relaxed">
          {subtitle}
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-4 self-start md:self-auto">
      <p className="flex items-center gap-2.5 md:border-r md:border-slate-200 md:pr-4">
        <span className="h-12 w-12 flex items-center justify-center rounded-full border border-slate-200 text-sm font-bold text-ink tabular-nums">{part({ day: 'numeric' })}</span>
        <span className="flex flex-col leading-tight">
          <span className="text-sm font-bold text-ink">{part({ weekday: 'long' })}</span>
          <span className="text-xs text-slate-600">{part({ month: 'long', year: 'numeric' })}</span>
        </span>
      </p>

      {/* Pintasan ke halaman Panduan MITI */}
      <Link
        to="/panduan-miti"
        data-tour="beranda-panduan"
        className="ss-lift flex items-center gap-2.5 bg-pink-soft px-3.5 py-2 rounded-xl transition hover:brightness-95 focus-visible:ring-2 focus-visible:ring-brand outline-none"
      >
        <div className="w-8 h-8 rounded-lg bg-white text-brand flex items-center justify-center shrink-0">
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">auto_stories</span>
        </div>
        <div className="flex flex-col">
          <span className="text-xs font-bold text-ink">Panduan MITI 4.2.1</span>
          <span className="text-[11px] text-slate-700">Kode, skor &amp; proses MI</span>
        </div>
      </Link>
      </div>
    </div>
  )
}
