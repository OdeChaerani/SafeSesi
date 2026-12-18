import { useCallback } from 'react'
import { useRequest } from '../../hooks/useRequest'
import { getBriefingTopics } from '../../services/sessions'
import { ErrorState } from '../ui/SectionState'
import Button from '../ui/Button'
import Panel from '../ui/Panel'

const DOTS = ['bg-brand-line', 'bg-cream', 'bg-pink-soft']

/** Catatan topik (hanya yang terisi, disaring backend) dari sesi yang akan dilanjutkan. */
export default function PreviousSessionNotes({ sessionId, sessionLabel, onOpenFeedback }) {
  const load = useCallback(() => getBriefingTopics(sessionId), [sessionId])
  const { data, error, isLoading, reload } = useRequest(load)

  let content
  if (error) {
    content = <ErrorState message={`Catatan sesi sebelumnya belum bisa dimuat. ${error.message}`} onRetry={reload} plain compact />
  } else if (isLoading) {
    // Catatan sesi lain tidak boleh terlihat saat pilihan baru sedang dimuat.
    content = (
      <div role="status" className="flex flex-col gap-2">
        <span className="sr-only">Memuat catatan sesi sebelumnya</span>
        {[0, 1].map((key) => (
          <span key={key} className="ss-skeleton block h-16 rounded-xl" />
        ))}
      </div>
    )
  } else if (data.topics.length === 0) {
    content = <p className="text-xs text-slate-600">Belum ada catatan pembahasan dari sesi ini.</p>
  } else {
    content = (
      <ul className="divide-y divide-slate-100">
        {data.topics.map((topic, index) => (
          <li key={topic.name} className="ss-fade-up flex gap-3 py-3 first:pt-0 last:pb-0" style={{ animationDelay: `${index * 60}ms` }}>
            <span className={`w-8 h-8 shrink-0 rounded-full text-ink flex items-center justify-center ${DOTS[index % DOTS.length]}`}>
              <span className="material-symbols-outlined !text-[16px]" aria-hidden="true">sticky_note_2</span>
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold text-ink break-words">{topic.name}</h3>
              <p className="text-xs text-slate-700 leading-relaxed mt-0.5 break-words">{topic.description}</p>
            </div>
          </li>
        ))}
      </ul>
    )
  }

  return (
    <Panel as="section" round="2xl" data-tour="briefing-catatan" aria-labelledby="catatan-sebelumnya" className="p-5 flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 id="catatan-sebelumnya" className="text-base font-bold font-display text-ink">Catatan dari {sessionLabel}</h2>
        <Button variant="outline" size="sm" icon="assessment" className="min-h-9" onClick={() => onOpenFeedback(sessionId)}>
          Lihat evaluasi
        </Button>
      </div>
      {content}
    </Panel>
  )
}
