import { Fragment, useState } from 'react'
import Badge from '../ui/Badge'
import CountUp from '../ui/CountUp'
import { TurnChips, TurnText } from './Evidence'
import ThresholdBar from './ThresholdBar'
import Card from './Card'
import { EmptyState } from '../ui/SectionState'
import { MITI_CODES, codeFullName, codeLabel } from '../../utils/mitiCodes'
import { turnsByCode } from '../../utils/evaluationView'
import { num, codeChip } from '../../utils/evaluationShared'
import { CodeChip, Term, Reason } from './Bits'
import { usePrinting } from '../../context/printContext'
import { REFERENCE_NOTE } from './SummaryTab'
import Panel from '../ui/Panel'

/** empty: kalimat pengganti saat nilai tidak dapat dihitung. scale: batang acuan (tanpa ini: angka saja). */
export function MeasureCard({ label, name, meaning, description, measure, display = num, formula, note, empty, scale, delay, icon, tone = ['bg-brand-line', 'text-brand'] }) {
  const [band, ink] = tone
  return (
    <Panel round="2xl" style={{ animationDelay: `${delay}ms` }} className="break-inside-avoid ss-fade-up overflow-hidden flex flex-col">
      {/* Gaya sama dengan StatCards di beranda: pita pastel dan ikon besar. */}
      <div className={`h-12 px-5 flex items-end print:hidden ${band}`}>
        <span className={`material-symbols-outlined !text-[34px] translate-y-3 ${ink}`} aria-hidden="true">{icon}</span>
      </div>
      <div className="px-5 pt-5 pb-2 flex flex-col items-start gap-2">
      {label && <h3 className="text-[10px] font-bold uppercase tracking-wide text-slate-600">{label}</h3>}
      <div className="flex flex-wrap items-baseline gap-x-2 text-ink">
        {meaning ? <span className="text-base font-bold"><Term meaning={meaning}>{name}</Term></span> : <h3 className="text-base font-bold">{name}</h3>}
        {measure.value != null && (
          <span className="text-3xl font-bold font-display text-brand"><CountUp value={measure.value} format={display} /></span>
        )}
      </div>
      {description && <p className="-mt-1.5 text-[11px] leading-snug text-slate-600">{description}</p>}
      </div>
      <div className="px-5 py-4 flex flex-col items-start gap-2">
      {measure.value == null ? (
        <p className="bg-cream rounded-xl px-3 py-2 text-xs font-semibold text-ink">{empty}</p>
      ) : (
        <>
          <div className="bg-brand-soft rounded-full px-3 py-1 text-[11px] font-semibold text-ink">{formula}</div>
          {scale && <ThresholdBar name={name} value={measure.value} thresholds={measure.reference_thresholds} {...scale} />}
        </>
      )}
      {note && <div className="text-[11px] leading-relaxed text-slate-600">{note}</div>}
      </div>
    </Panel>
  )
}

function CodeTable({ frequencies, codesByTurn }) {
  const total = Object.keys(MITI_CODES).reduce((sum, code) => sum + (frequencies[code] || 0), 0)
  const turnsOf = turnsByCode(codesByTurn)
  const [open, setOpen] = useState({})
  const printing = usePrinting()
  return (
    <Card
      title="Frekuensi kode perilaku"
      subtitle="Berdasarkan MITI Coding Manual 4.2.1"
      icon="format_list_bulleted"
      action={<Badge variant="neutral">Total {total} perilaku dikodekan</Badge>}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-brand-line text-[11px] text-brand">
            <tr>
              <th scope="col" className="rounded-l-full px-4 py-3 font-bold">Kode</th>
              <th scope="col" className="px-3 py-2 font-bold">Nama lengkap</th>
              <th scope="col" className="hidden md:table-cell px-3 py-2 font-bold">Keterangan singkat</th>
              <th scope="col" className="rounded-r-full px-3 py-3 font-bold text-center">Jumlah</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {Object.entries(MITI_CODES).map(([code, meta]) => {
              const n = frequencies[code] || 0
              const turnNos = turnsOf[code] || []
              const expanded = Boolean(open[code])
              return (
                <Fragment key={code}>
                  <tr className="hover:bg-slate-50 transition-colors">
                    <td className="px-3 py-2.5">
                      <span className={`inline-block whitespace-nowrap rounded-md px-2 py-0.5 font-bold ${codeChip(code)}`}>{meta.label}</span>
                    </td>
                    <td className="px-3 py-2.5 font-semibold text-ink">{codeFullName(code)}</td>
                    <td className="hidden md:table-cell px-3 py-2.5 text-slate-600">{meta.info}</td>
                    <td className="px-3 py-2.5 text-center">
                      {n && printing ? (
                        <span className="font-bold text-ink">{n}</span>
                      ) : n ? (
                        <button
                          type="button"
                          aria-expanded={expanded}
                          aria-controls={`giliran-kode-${code}`}
                          aria-label={`${n} ${codeLabel(code)}. ${expanded ? 'Sembunyikan' : 'Tampilkan'} giliran`}
                          onClick={() => setOpen((o) => ({ ...o, [code]: !o[code] }))}
                          className="inline-flex min-h-7 items-center gap-0.5 rounded-full bg-brand-soft pl-2.5 pr-1 font-bold text-ink cursor-pointer hover:bg-brand-line focus-visible:ring-2 focus-visible:ring-brand outline-none"
                        >
                          {n}
                          <span className={`material-symbols-outlined !text-[16px] transition-transform ${expanded ? 'rotate-180' : ''}`} aria-hidden="true">expand_more</span>
                        </button>
                      ) : (
                        <span className="inline-flex min-w-7 h-7 px-1.5 items-center justify-center rounded-full bg-slate-100 text-slate-500">0</span>
                      )}
                    </td>
                  </tr>
                  {expanded && (
                    <tr id={`giliran-kode-${code}`}>
                      <td colSpan={4} className="px-3 py-1">
                        <p className="text-[11px] text-slate-600">Dihitung di giliran (satu kali per volley):</p>
                        <div className="mt-0.5">
                          <TurnChips turnNos={turnNos} />
                        </div>
                      </td>
                    </tr>
                  )}
                </Fragment>
              )
            })}
          </tbody>
        </table>
      </div>
    </Card>
  )
}

function AlternativesCard({ evaluation, turns }) {
  const items = evaluation.feedback.filter((f) => f.kind === 'alternative_response')
  const codesOf = (n) => evaluation.codes_by_turn.find((t) => t.turn_no === n)?.codes || []
  const clientAfter = (n) => turns.find((t) => t.turn_no > n && t.speaker === 'client')
  if (items.length === 0) {
    return (
      <Card>
        <EmptyState plain titleAs="h3" icon="lightbulb" title="Belum ada contoh">Belum ada contoh respons untuk sesi ini.</EmptyState>
      </Card>
    )
  }
  return (
    <>
      <p className="ss-keep-next text-[11px] text-onpage-muted">Contoh untuk belajar, bukan satu-satunya jawaban benar.</p>
      {items.map((f, i) => {
        const client = clientAfter(f.turn_no)
        const codes = codesOf(f.turn_no)
        return (
          <article
            key={i}
            style={{ animationDelay: `${i * 80}ms` }}
            className="group/alt ss-fade-up bg-white rounded-2xl p-5 border border-slate-200 flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="w-7 h-7 rounded-full bg-brand text-white text-xs font-bold flex items-center justify-center" aria-hidden="true">{i + 1}</span>
                {codes.map((u) => <CodeChip key={u.unit_no} code={u.code} />)}
              </div>
              <TurnChips turnNos={[f.turn_no, ...(f.evidence_turn_nos ?? [])]} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-stretch">
              <div className="bg-brand-soft rounded-2xl p-4">
                <span className="text-[10px] font-bold uppercase tracking-wide text-brand">Ucapan konselor</span>
                <p className="text-sm text-ink mt-1">“{f.excerpt}”</p>
                {client && <p className="text-xs text-slate-700 mt-2 border-t border-brand/15 pt-2">Klien: “{client.content}”</p>}
              </div>
              <span className="material-symbols-outlined self-center justify-self-center w-9 h-9 rounded-full bg-brand text-white !text-[20px] !flex items-center justify-center rotate-90 md:rotate-0 transition-transform md:group-hover/alt:translate-x-1" aria-hidden="true">arrow_forward</span>
              <div className="bg-cream rounded-2xl p-4">
                <span className="text-[10px] font-bold uppercase tracking-wide text-amber-800">Bisa dicoba</span>
                <p className="text-sm font-semibold text-ink mt-1">“{f.content}”</p>
              </div>
            </div>
            {f.explanation && (
              <p className="flex gap-2 text-xs text-ink leading-relaxed bg-surface-container-low rounded-lg p-2.5">
                <span className="material-symbols-outlined !text-[16px] text-brand" aria-hidden="true">tips_and_updates</span>
                <span><TurnText text={f.explanation} /></span>
              </p>
            )}
            {codes.length > 0 && (
              <Reason label="Kenapa diberi kode ini">
                <ul className="flex flex-col gap-1">
                  {codes.map((u) => <li key={u.unit_no}><b>{codeLabel(u.code)}</b> · <TurnText text={u.reason} /></li>)}
                </ul>
              </Reason>
            )}
          </article>
        )
      })}
    </>
  )
}

export function MitiTab({ evaluation, turns, isShort }) {
  const sm = evaluation.summary_measures
  const cr = sm.pct_complex_reflection
  const rq = sm.reflection_question_ratio
  const reflections = rq.counts.SR + rq.counts.CR
  const sum = (counts) => Object.entries(counts).map(([code, n]) => `${codeLabel(code)} ${n}`).join(' + ')
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <MeasureCard
          icon="psychology" label="Complex Reflection" meaning="Persentase refleksi kompleks (CR) dari semua refleksi." name="%CR" measure={cr} display={(v) => `${num(v)}%`} delay={0}
          formula={`CR ${cr.counts.CR} dari ${reflections} refleksi (SR+CR)`}
          empty="Belum ada refleksi — tidak dapat dihitung"
          scale={{ min: 0, max: 100, unit: '%' }}
        />
        <MeasureCard
          icon="balance" tone={['bg-cream', 'text-amber-700']} label="Reflection : Question" meaning="Jumlah refleksi untuk tiap pertanyaan." name="R:Q" measure={rq} delay={60}
          formula={`${reflections} refleksi · ${rq.counts.Q} pertanyaan`}
          empty={`Refleksi (SR+CR): ${reflections} · Pertanyaan (Q): ${rq.counts.Q} — rasio tidak dapat dihitung`}
          // shortcut: skala berhenti di 3; rasio yang lebih besar tampil penuh, angkanya tetap benar.
          scale={{ min: 0, max: 3 }}
        />
        <MeasureCard meaning="MI-Adherent: jumlah perilaku yang sejalan dengan MI." icon="thumb_up" tone={['bg-emerald-100', 'text-emerald-700']} label="MI-Adherent" name="Total MIA" measure={sm.total_mia} delay={120} formula={sum(sm.total_mia.counts)} note="Affirm, Seeking Collaboration, dan Emphasizing Autonomy." />
        <MeasureCard meaning="MI Non-Adherent: jumlah perilaku yang tidak sejalan dengan MI." icon="report" tone={['bg-pink-soft', 'text-rose-700']} label="MI Non-Adherent" name="Total MINA" measure={sm.total_mina} delay={180} formula={sum(sm.total_mina.counts)} note="Persuade (tanpa izin) dan Confront." />
      </div>
      <p className="text-[11px] text-onpage-muted">{REFERENCE_NOTE}</p>
      <CodeTable frequencies={evaluation.frequencies} codesByTurn={evaluation.codes_by_turn} />
      {!isShort && (
        <>
          <h2 className="mt-2 text-lg font-bold font-display text-onpage">Contoh respons lain</h2>
          <AlternativesCard evaluation={evaluation} turns={turns} />
        </>
      )}
    </>
  )
}

// --- Tab Transkrip (g) ---------------------------------------------------------------------
