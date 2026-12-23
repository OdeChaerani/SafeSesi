import { useState } from 'react'
import { DEFAULT_FONT_SIZE, MAX_FONT_SIZE, MIN_FONT_SIZE, useFontSizePreference } from '../../hooks/useAppearance'

/** `withReset` menampilkan keterangan ukuran bawaan dan tombol Reset (dipakai di halaman profil). */
export default function TextSizeOptions({ withReset = false }) {
  const { fontSize, setFontSize } = useFontSizePreference()
  const [draft, setDraft] = useState(null) // teks yang sedang diketik; null = tampilkan ukuran tersimpan
  const buttonClass = `flex ${withReset ? 'h-9 w-9' : 'h-7 w-7'} shrink-0 items-center justify-center rounded-full border border-slate-200 bg-brand-faint text-brand hover:bg-brand-soft disabled:opacity-30 disabled:cursor-not-allowed cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`

  const commit = () => {
    const value = Math.round(Number(draft))
    if (draft !== '' && Number.isFinite(value)) setFontSize(Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, value)))
    setDraft(null)
  }

  const numberInput = (
    <input
          type="text"
          inputMode="numeric"
          aria-label={`Ukuran teks dasar, ${MIN_FONT_SIZE} sampai ${MAX_FONT_SIZE} piksel`}
          value={draft ?? fontSize}
          onChange={(event) => setDraft(event.target.value.replace(/\D/g, '').slice(0, 2))}
          onFocus={(event) => event.target.select()}
          onBlur={commit}
          onKeyDown={(event) => event.key === 'Enter' && event.currentTarget.blur()}
          className={`${withReset ? 'h-9 w-16 text-base' : 'h-7 w-11 text-sm'} rounded-full border border-slate-200 bg-white text-center font-semibold tabular-nums text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent`}
        />
  )

  return (
    <div>
      {withReset && <div className="mb-2 flex justify-center">{numberInput}</div>}
      <div role="group" aria-label="Ukuran teks dasar" className="flex items-center justify-center gap-2">
        <button type="button" aria-label="Perkecil teks" disabled={fontSize <= MIN_FONT_SIZE} onClick={() => setFontSize(fontSize - 1)} className={buttonClass}>
          <span className="material-symbols-outlined !text-[16px]" aria-hidden="true">remove</span>
        </button>
        {withReset
          ? <input type="range" aria-label="Ukuran teks dasar" min={MIN_FONT_SIZE} max={MAX_FONT_SIZE} step="1" value={fontSize} aria-valuetext={`${fontSize} piksel`} onChange={(event) => setFontSize(Number(event.target.value))} className="h-9 w-full min-w-0 flex-1 cursor-pointer accent-brand focus-visible:outline-accent" />
          : numberInput}
        <button type="button" aria-label="Perbesar teks" disabled={fontSize >= MAX_FONT_SIZE} onClick={() => setFontSize(fontSize + 1)} className={buttonClass}>
          <span className="material-symbols-outlined !text-[16px]" aria-hidden="true">add</span>
        </button>
      </div>
      {withReset && <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
        <span className="text-xs text-slate-600">Ukuran bawaan: {DEFAULT_FONT_SIZE} (rentang {MIN_FONT_SIZE}–{MAX_FONT_SIZE})</span>
        <button type="button" onClick={() => setFontSize(DEFAULT_FONT_SIZE)} disabled={fontSize === DEFAULT_FONT_SIZE} className="min-h-8 rounded-lg px-2 text-xs font-semibold text-brand hover:bg-brand-soft disabled:opacity-40 disabled:cursor-default cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent">Reset</button>
      </div>}
    </div>
  )
}
