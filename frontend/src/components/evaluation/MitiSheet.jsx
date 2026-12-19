import { MITI_CODES, codeFullName } from '../../utils/mitiCodes'
import { MITI_GLOBALS } from '../../utils/mitiGlobals'
import { num } from '../../utils/evaluationShared'
import { PrintReviews } from '../lecturer/ReviewPanel'

const GROUPS = [
  ['Technical', 'technical_global', ['cultivating_change_talk', 'softening_sustain_talk']],
  ['Relational', 'relational_global', ['partnership', 'empathy']],
]

const cell = 'border border-brand-muted px-3 py-1'
const head = `${cell} bg-brand-line text-left font-bold text-brand`
const value = (measure, suffix = '') => (measure.value == null ? 'Tidak dinilai' : `${num(measure.value)}${suffix}`)

function Fields({ rows }) {
  return (
    <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 content-start">
      {rows.filter(([, text]) => text).map(([term, text]) => (
        <div key={term} className="contents">
          <dt className="text-slate-600">{term}</dt>
          <dd className="font-bold break-words">{text}</dd>
        </div>
      ))}
    </dl>
  )
}

/**
 * Halaman pertama PDF: mengikuti format lembar pengodean MITI 4.2.1, ditambah identitas, klien, ukuran ringkasan,
 * dan penilaian dosen. Hanya ringkasan publik klien yang boleh tampil: lembar ini dipegang mahasiswa.
 */
export default function MitiSheet({ scenario, evaluation, identity, session, reviews }) {
  const sm = evaluation.summary_measures
  const scoreOf = (dimension) => evaluation.global_scores.find((g) => g.dimension === dimension)?.score
  const total = Object.keys(MITI_CODES).reduce((sum, code) => sum + (evaluation.frequencies[code] || 0), 0)
  return (
    <div className="flex flex-col gap-4 text-base text-ink">
      <header>
        <h1 className="text-2xl font-bold font-display">Lembar Pengodean MITI 4.2.1 · SafeSesi</h1>
        <p className="text-sm text-slate-600">
          Umpan balik latihan, dikodekan otomatis. Bukan nilai akhir, bukan penilaian kompetensi konseling, dan bukan diagnosis.
        </p>
      </header>

      <div className="grid grid-cols-2 gap-4">
        <Fields rows={identity} />
        <Fields rows={session} />
      </div>

      <section aria-label="Klien" className="border border-brand-muted p-2">
        <Fields
          rows={[
            ['Klien', `${scenario.client_name}, ${scenario.client_age} tahun, ${scenario.client_role}`],
            ['Target perubahan', scenario.change_target?.trim() || 'Belum ditetapkan'],
          ]}
        />
      </section>

      <table className="w-full border-collapse">
        <caption className="pb-1 text-left font-bold">Global Ratings (1–5)</caption>
        {GROUPS.map(([group, measure, dimensions]) => (
          <tbody key={group}>
            <tr>
              <th scope="colgroup" colSpan={6} className={head}>
                {group} Components · gabungan: {value(sm[measure])}
              </th>
            </tr>
            {dimensions.map((dimension) => (
              <tr key={dimension}>
                <th scope="row" className={`${cell} w-2/5 text-left font-normal`}>{MITI_GLOBALS[dimension].name}</th>
                {[1, 2, 3, 4, 5].map((n) => (
                  <td key={n} className={`${cell} text-center`}>
                    <span className={`inline-flex h-6 w-6 items-center justify-center rounded-full ${scoreOf(dimension) === n ? 'border-2 border-ink font-bold' : ''}`}>{n}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>

      <table className="w-full border-collapse">
        <caption className="pb-1 text-left font-bold">Behavior Counts</caption>
        <thead>
          <tr>
            <th scope="col" className={head}>Perilaku</th>
            <th scope="col" className={`${head} w-20 !text-center`}>Total</th>
          </tr>
        </thead>
        <tbody>
          {Object.keys(MITI_CODES).map((code) => (
            <tr key={code}>
              <th scope="row" className={`${cell} text-left font-normal`}>{codeFullName(code)}</th>
              <td className={`${cell} w-20 text-center font-bold`}>{evaluation.frequencies[code] || 0}</td>
            </tr>
          ))}
          <tr>
            <th scope="row" className={head}>Semua perilaku</th>
            <td className={`${head} text-center`}>{total}</td>
          </tr>
        </tbody>
      </table>

      <table className="w-full border-collapse text-center">
        <caption className="pb-1 text-left font-bold">Ukuran ringkasan</caption>
        <tbody>
          <tr>
            {['%CR', 'R:Q', 'Total MIA', 'Total MINA'].map((label) => <th key={label} scope="col" className={`${cell} bg-brand-line font-bold text-brand`}>{label}</th>)}
          </tr>
          <tr>
            <td className={cell}>{value(sm.pct_complex_reflection, '%')}</td>
            <td className={cell}>{value(sm.reflection_question_ratio)}</td>
            <td className={cell}>{value(sm.total_mia)}</td>
            <td className={cell}>{value(sm.total_mina)}</td>
          </tr>
        </tbody>
      </table>

      {evaluation.limitation_notes?.length > 0 && (
        <ul className="list-disc pl-4 text-sm text-slate-600">
          {evaluation.limitation_notes.map((note) => <li key={note}>{note}</li>)}
        </ul>
      )}

      {/* shortcut: catatan dosen yang sangat panjang bisa meluber ke halaman kedua; potong bila itu sering terjadi. */}
      {reviews?.reviews.length > 0 && (
        <div className="[&_h2]:!text-base [&_ul]:!text-sm">
          <PrintReviews reviews={reviews.reviews} average={reviews.score_average} />
        </div>
      )}
    </div>
  )
}
