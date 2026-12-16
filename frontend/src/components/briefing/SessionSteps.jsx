import Panel from '../ui/Panel'

const STEPS = [
  { icon: 'mic', title: 'Cek perangkat', text: 'Pastikan mikrofon dan kamera siap.', tone: 'bg-pink-soft' },
  { icon: 'forum', title: 'Sesi percakapan', text: 'Berlatih konseling dengan klien virtual.', tone: 'bg-brand-line' },
  { icon: 'insights', title: 'Umpan balik', text: 'Akhiri sesi, lalu jalankan evaluasi.', tone: 'bg-cream' },
]

export default function SessionSteps() {
  return (
    <ol aria-label="Alur latihan" className="grid gap-3 sm:grid-cols-3">
      {STEPS.map((step, index) => (
        <Panel as="li" key={step.title} round="2xl" className="ss-fade-up flex items-center gap-3 p-3" style={{ animationDelay: `${index * 60}ms` }}>
          <span className={`w-11 h-11 shrink-0 rounded-full text-ink flex items-center justify-center ${step.tone}`}>
            <span className="material-symbols-outlined !text-[20px]" aria-hidden="true">{step.icon}</span>
          </span>
          <div className="min-w-0">
            <h3 className="text-xs font-bold text-ink">{index + 1}. {step.title}</h3>
            <p className="text-[11px] text-slate-600 leading-snug">{step.text}</p>
          </div>
        </Panel>
      ))}
    </ol>
  )
}
