import CountUp from './CountUp'
import Panel from './Panel'
import Tooltip from './Tooltip'

// Kepala pastel dan warna ikonnya.
const TONES = [['bg-brand-line', 'text-brand'], ['bg-cream', 'text-amber-700'], ['bg-pink-soft', 'text-rose-700'], ['bg-emerald-100', 'text-emerald-700']]

/**
 * stats: [{ id, title, icon, subtitle, source, value, format?, unit? }]
 * source = hasil useRequest tempat angka itu berasal; tiap kartu memuat dan gagal sendiri-sendiri.
 */
export default function StatCards({ stats, className = 'grid grid-cols-2 lg:grid-cols-4 gap-3.5' }) {
  return (
    <div className={className}>
      {stats.map((stat, index) => {
        const { data, error, reload } = stat.source
        const isReady = data !== undefined
        const [band, ink] = TONES[index % TONES.length]
        return (
          <Panel
            key={stat.id}
            round="2xl"
            className="ss-fade-up overflow-hidden flex flex-col transition-all duration-200 hover:-translate-y-0.5"
            style={{ animationDelay: `${index * 60}ms` }}
          >
            <div className={`h-12 px-4 flex items-end ${band}`}>
              <span className={`material-symbols-outlined !text-[34px] translate-y-3 ${ink}`} aria-hidden="true">{stat.icon}</span>
            </div>
            <div className="px-4 pt-5 pb-3 flex flex-col">
              <span className="text-sm font-bold font-display text-ink">{stat.title}</span>
              <div className="min-h-9 flex flex-wrap items-baseline gap-x-1.5">
                {isReady ? (
                  <>
                    <span className="text-2xl font-bold font-display text-ink">
                      <span aria-hidden="true">
                        <CountUp value={stat.value} format={stat.format} />
                      </span>
                      <span className="sr-only">{stat.format ? stat.format(stat.value) : stat.value}</span>
                    </span>
                    {stat.unit && <span className="text-xs text-slate-500 font-medium">{stat.unit}</span>}
                  </>
                ) : error ? (
                  <Tooltip text={error.message} decorative focusable={false}><button
                    type="button"
                    onClick={reload}
                    className="self-center min-h-8 text-xs font-semibold text-rose-700 underline cursor-pointer"
                  >
                    Gagal dimuat. Coba lagi
                  </button></Tooltip>
                ) : (
                  <span className="ss-skeleton self-center block h-6 w-14 rounded">
                    <span className="sr-only">Memuat {stat.title}</span>
                  </span>
                )}
              </div>
              <span className="text-[11px] leading-snug text-slate-600">{stat.subtitle}</span>
            </div>
          </Panel>
        )
      })}
    </div>
  )
}
