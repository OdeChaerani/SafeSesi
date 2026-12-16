import Panel from './Panel'

const TONES = {
  purple: ['bg-brand-line', 'text-brand'],
  cream: ['bg-cream', 'text-amber-700'],
  pink: ['bg-pink-soft', 'text-rose-700'],
}

/** Kartu ringkas bergaya StatCards: pita pastel berikon, label, lalu isi. */
export default function InfoCard({ icon, label, tone = 'purple', children }) {
  const [band, ink] = TONES[tone]
  return (
    <Panel round="2xl" className="ss-fade-up overflow-hidden flex flex-col">
      <div className={`h-12 px-4 flex items-end ${band}`}>
        <span className={`material-symbols-outlined !text-[34px] translate-y-3 ${ink}`} aria-hidden="true">{icon}</span>
      </div>
      <div className="min-w-0 px-4 pt-5 pb-3">
        <p className="text-sm font-bold font-display text-ink">{label}</p>
        <p className="text-sm font-semibold text-ink">{children}</p>
      </div>
    </Panel>
  )
}
