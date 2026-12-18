import { TurnChips, TurnText } from './Evidence'
import Card from './Card'
import { EmptyState } from '../ui/SectionState'
import { groupProcesses, seenSpans } from '../../utils/evaluationView'
import { PROCESSES } from '../../utils/evaluationShared'

const BANDS = ['bg-brand-line', 'bg-cream', 'bg-pink-soft', 'bg-emerald-100']

export function ProcessTab({ processes, turns, isShort }) {
  const byName = groupProcesses(processes)
  if (isShort) {
    return (
      <Card>
        <EmptyState plain titleAs="h3" icon="schedule" title="Tidak diamati">Sesi 5 menit atau kurang terlalu pendek untuk mengamati proses MI.</EmptyState>
      </Card>
    )
  }
  return (
    <>
      <p className="text-[11px] text-onpage-muted">Proses MI yang terlihat. Tanpa skor, dan bukan tahap wajib.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
        {Object.entries(PROCESSES).map(([key, meta], index) => {
          const spans = seenSpans(byName[key])
          const seen = spans.length > 0
          return (
            <article key={key} style={{ animationDelay: `${index * 70}ms` }} className="ss-fade-up bg-white rounded-2xl overflow-hidden border border-slate-200 flex flex-col">
              {/* Warna hanya untuk proses yang berbukti; yang belum terlihat tetap abu. */}
              <div className={`p-4 flex items-center gap-3 text-ink ${seen ? BANDS[index] : 'bg-slate-100'}`}>
                <span className="w-11 h-11 shrink-0 rounded-full bg-white text-brand flex items-center justify-center">
                  <span className="material-symbols-outlined !text-[22px]" aria-hidden="true">{meta.icon}</span>
                </span>
                <div>
                  <h3 className="font-bold font-display text-sm">{meta.name}</h3>
                  <p className="text-[11px] text-slate-700">{meta.info}</p>
                </div>
              </div>
              {seen ? (
                <ul className="flex flex-col divide-y divide-slate-100">
                  {spans.map((p, i) => (
                    <li key={i} className="p-3.5 flex flex-col items-start gap-2.5">
                      <p className="text-xs leading-relaxed text-ink"><TurnText text={p.reason} /></p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                          <span className="material-symbols-outlined !text-[16px] text-brand" aria-hidden="true">check_circle</span>
                          Terlihat di giliran
                        </span>
                        <TurnChips turnNos={turns.map((t) => t.turn_no).filter((n) => n >= p.start_turn_no && n <= p.end_turn_no)} />
                      </div>
                    </li>
                  ))}
                </ul>
              ) : (
                <div className="p-3.5">
                  <span className="text-xs text-slate-600">Belum cukup bukti</span>
                </div>
              )}
            </article>
          )
        })}
      </div>
    </>
  )
}

// --- Halaman ------------------------------------------------------------------------------
