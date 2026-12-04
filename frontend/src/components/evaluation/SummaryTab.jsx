import { TurnChips, TurnText } from './Evidence'
import InfoPopover from './InfoPopover'
import Card from './Card'
import { MITI_GLOBALS } from '../../utils/mitiGlobals'
import { SHORT_SESSION_S, LIMITED_SESSION_S, num } from './evaluationShared'
import { Term, Reason } from './Bits'
import { MeasureCard } from './MitiTab'

function SessionLimit({ seconds }) {
  if (seconds == null || seconds >= LIMITED_SESSION_S) return null
  const short = seconds <= SHORT_SESSION_S
  return (
    <div className="flex gap-3 items-start bg-amber-50 border border-amber-200/60 rounded-xl px-4 py-3">
      <span className="material-symbols-outlined text-amber-700 text-[20px]">schedule</span>
      <p className="text-xs md:text-sm text-amber-900">
        {short
          ? 'Sesimu 5 menit atau kurang, jadi yang dinilai hanya kode perilaku. Skor, umpan balik, dan pengamatan proses MI butuh percakapan yang lebih panjang.'
          : 'Sesimu kurang dari 10 menit. Skor tetap ditampilkan, tapi baca dengan hati-hati karena percakapannya masih pendek.'}
      </p>
    </div>
  )
}

export const REFERENCE_NOTE = 'Acuan cukup/baik merupakan usulan ahli dalam manual MITI 4.2.1, bukan penentu kelulusan.'

// Pengelompokan seperti formulir MITI: tiap nilai gabungan dan dua skor penyusunnya sekolom.
const GLOBAL_GROUPS = [
  { measure: 'technical_global', dimensions: ['cultivating_change_talk', 'softening_sustain_talk'] },
  { measure: 'relational_global', dimensions: ['partnership', 'empathy'] },
]

function EvidenceRow({ label, turnNos }) {
  if (!turnNos?.length) return null
  return (
    <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="text-[11px] font-semibold text-ink">{label}</span>
      <TurnChips turnNos={turnNos} />
    </span>
  )
}

// Kedua grup satu warna ungu; kuning hanya untuk "di bawah acuan cukup" (ThresholdBar).
function GlobalScore({ score: g }) {
  const meta = MITI_GLOBALS[g.dimension]
  return (
    <div className="rounded-xl p-3 flex flex-col gap-2 bg-brand-soft">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 break-words">
          <h3 className="text-xs font-bold text-ink">{meta.name}</h3>
          <p className="text-[11px] leading-snug text-slate-600">{meta.description}</p>
        </div>
        <span className="shrink-0 text-xl font-bold text-ink">{g.score}</span>
      </div>
      <div role="img" aria-label={`Skor ${g.score} dari 5`} className="grid grid-cols-5 gap-1">
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} className="h-2 rounded-full bg-white overflow-hidden">
            {i <= g.score && <span className="ss-grow-x block h-full bg-brand-muted" style={{ animationDelay: `${i * 90}ms` }} />}
          </span>
        ))}
      </div>
      <Reason>
        <TurnText text={g.reason} />
        <EvidenceRow label="Yang sudah dilakukan" turnNos={g.supporting_turn_nos} />
        <EvidenceRow label="Yang menahan skor" turnNos={g.limiting_turn_nos} />
      </Reason>
    </div>
  )
}

/** "(CCT + SST) / 2": singkatan diberi tooltip nama lengkap. */
function Formula({ dimensions }) {
  const [a, b] = dimensions.map((d) => {
    const { name, short } = MITI_GLOBALS[d]
    return short ? <Term meaning={name}>{short}</Term> : name
  })
  return <>({a} + {b}) / 2</>
}

/** Nilai gabungan, bergaya statistik di Detail MITI. */
function GlobalMeasure({ group, evaluation, delay }) {
  const measure = evaluation.summary_measures[group.measure]
  const { name, description } = MITI_GLOBALS[group.measure]
  return (
    <MeasureCard
      name={name}
      description={description}
      measure={measure}
      delay={delay}
      formula={
        <>
          <Formula dimensions={group.dimensions} />
          {measure.value != null && ` = (${group.dimensions.map((d) => num(measure.scores[d])).join(' + ')}) / 2 = ${num(measure.value)}`}
        </>
      }
      empty="Tidak dinilai"
      scale={{ min: 1, max: 5, showEnds: true }}
      note={
        <span className="flex items-center gap-1">
          Acuan hanya berlaku untuk nilai gabungan.
          <InfoPopover label={`Tentang acuan ${name}`}>Skala 1–5, tidak dijumlahkan. {REFERENCE_NOTE}</InfoPopover>
        </span>
      }
    />
  )
}

function GlobalGroup({ group, evaluation }) {
  const scores = group.dimensions.map((d) => evaluation.global_scores.find((g) => g.dimension === d)).filter(Boolean)
  return (
    <div className="min-w-0 flex flex-col gap-3">
      {scores.map((g) => <GlobalScore key={g.dimension} score={g} />)}
    </div>
  )
}

function FeedbackColumn({ title, icon, tone, items, empty }) {
  return (
    <section className={`ss-fade-up rounded-xl p-4 flex flex-col gap-2.5 border ${tone.box}`}>
      <h2 className="flex items-center gap-2 text-sm font-bold text-ink">
        <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${tone.chip}`}>
          <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">{icon}</span>
        </span>
        {title}
      </h2>
      {items.length === 0 && <p className="text-xs text-slate-700">{empty}</p>}
      <ul className="flex flex-col gap-2">
        {items.map((item, i) => (
          <li key={i} className={`rounded-lg p-3 flex flex-col items-start gap-1 ${tone.item}`}>
            <p className="text-xs leading-relaxed text-ink"><TurnText text={item.content} /></p>
            <p className="text-[11px] italic text-slate-600">“{item.excerpt}”</p>
            <TurnChips turnNos={[item.turn_no, ...(item.evidence_turn_nos ?? [])]} />
          </li>
        ))}
      </ul>
    </section>
  )
}

export function SummaryTab({ session, evaluation, isShort }) {
  return (
    <>
      <SessionLimit seconds={evaluation.assessed_duration_seconds ?? session.duration_seconds} />

      {!isShort && (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {GLOBAL_GROUPS.map((group, index) => (
              <GlobalMeasure key={group.measure} group={group} evaluation={evaluation} delay={index * 60} />
            ))}
          </div>

          <Card title="Penilaian global" icon="insights">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
              {GLOBAL_GROUPS.map((group) => (
                <GlobalGroup key={group.measure} group={group} evaluation={evaluation} />
              ))}
            </div>
          </Card>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 items-start">
            <FeedbackColumn
              title="Kekuatan"
              icon="thumb_up"
              tone={{ box: 'bg-white border-slate-100', chip: 'bg-brand text-white', item: 'bg-surface-container-low' }}
              items={evaluation.feedback.filter((f) => f.kind === 'strength')}
              empty="Belum terlihat cukup bukti untuk kekuatan tertentu."
            />
            <FeedbackColumn
              title="Bisa dikembangkan"
              icon="trending_up"
              tone={{ box: 'bg-white border-slate-100', chip: 'bg-accent text-ink', item: 'bg-amber-50' }}
              items={evaluation.feedback.filter((f) => f.kind === 'improvement')}
              empty="Tidak ada hal yang menonjol untuk dikembangkan."
            />
          </div>
        </>
      )}

    </>
  )
}

// --- Tab Detail MITI (e, f) ----------------------------------------------------------------
