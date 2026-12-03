import { avatarThumb } from '../simulation/avatarModels'
import Avatar from '../ui/Avatar'
import Button from '../ui/Button'
import { FACT_FIELDS, STEPS } from '../../utils/scenarioForm'

// Tata letak ditulis per isian; isian baru di scenarioForm.js perlu ditambahkan juga di sini.
const FIELDS = Object.fromEntries(STEPS.flatMap((s) => s.sections).flatMap((x) => x.fields).map((f) => [f.name, f]))
const LEVELS = FACT_FIELDS.find((f) => f.name === 'min_disclosure_level').options

const filled = (value) => Boolean(String(value ?? '').trim())
const optionLabel = (field, value) => field.options.find(([v]) => v === value)?.[1] ?? value

function Empty({ required }) {
  return <span className={required ? 'font-semibold text-amber-800' : 'text-slate-400'}>{required ? 'Wajib, belum diisi' : 'Tidak diisi'}</span>
}

const Label = ({ children }) => <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-1">{children}</p>

/** Isian berupa uraian. */
function Block({ name, values, className = '' }) {
  const { label, required } = FIELDS[name]
  return (
    <div className={`min-w-0 ${className}`}>
      <Label>{label}</Label>
      <p className="text-xs leading-relaxed text-[#1e1a34] break-words whitespace-pre-line">
        {filled(values[name]) ? values[name] : <Empty required={required} />}
      </p>
    </div>
  )
}

/** Isian berupa poin. */
function Points({ name, values, tone = 'bg-[#f4f2ff]' }) {
  const { label, required } = FIELDS[name]
  const points = String(values[name] ?? '').split('\n').filter(filled)
  return (
    <div className={`min-w-0 rounded-xl p-3 ${tone}`}>
      <Label>{label}</Label>
      {points.length ? (
        <ul className="list-disc pl-4 text-xs leading-relaxed text-[#1e1a34] break-words">
          {points.map((p, i) => <li key={i}>{p}</li>)}
        </ul>
      ) : (
        <p className="text-xs"><Empty required={required} /></p>
      )}
    </div>
  )
}

function Card({ step, onEdit, children }) {
  const { label, icon } = STEPS[step]
  return (
    <section aria-label={label} className="bg-white rounded-2xl border border-slate-100 shadow-xs p-4 md:p-5 flex flex-col gap-4">
      <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-2">
        <h3 className="flex items-center gap-2 text-sm font-bold text-[#1e1a34]">
          <span className="material-symbols-outlined text-[20px] text-[#352f55]" aria-hidden="true">{icon}</span>
          {label}
        </h3>
        <Button variant="ghost" size="sm" icon="edit" onClick={() => onEdit(step)} aria-label={`Ubah ${label}`}>Ubah</Button>
      </div>
      {children}
    </section>
  )
}

function Level({ value }) {
  const index = LEVELS.findIndex(([v]) => v === value)
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className="inline-flex gap-0.5" aria-hidden="true">
        {LEVELS.map(([v], i) => <span key={v} className={`w-3 h-1.5 rounded-full ${i <= index ? 'bg-[#352f55]' : 'bg-[#ddd6fe]'}`} />)}
      </span>
      {LEVELS[index]?.[1] ?? value}
    </span>
  )
}

function Tile({ label, children }) {
  return (
    <div className="min-w-0 rounded-xl bg-[#f4f2ff] p-3">
      <Label>{label}</Label>
      <div className="text-sm font-bold text-[#1e1a34] break-words">{children}</div>
    </div>
  )
}

function Persona({ persona }) {
  const chips = [
    ['cake', filled(persona.age) && `${persona.age} tahun`],
    ['person', persona.gender],
    ['school', persona.education],
    ['work', persona.occupation],
    ['favorite', persona.marital_status],
  ].filter(([, text]) => text)
  const avatar = persona.avatar_file
  return (
    <>
      <div className="flex items-center gap-3 rounded-xl bg-[#352f55] text-white p-4">
        <Avatar name={persona.name || '?'} src={avatar ? avatarThumb(avatar) : undefined} className="w-16 h-16 text-base" />
        <div className="min-w-0">
          <p className="text-base font-bold break-words">{persona.name || 'Nama belum diisi'}</p>
          <ul className="flex flex-wrap gap-1.5 mt-1.5">
            {chips.map(([icon, text]) => (
              <li key={icon} className="flex items-center gap-1 rounded-lg bg-white/15 px-2 py-0.5 text-[11px] break-all">
                <span className="material-symbols-outlined !text-[14px]" aria-hidden="true">{icon}</span>
                {text}
              </li>
            ))}
          </ul>
        </div>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Points name="personality" values={persona} />
        <Points name="communication_style" values={persona} />
      </div>
      <Block name="family_background" values={persona} />
      <Points name="additional_background" values={persona} />
    </>
  )
}

function Case({ content }) {
  return (
    <>
      <div>
        <p className="text-base font-bold font-display text-[#1e1a34] break-words">{content.title || <Empty required />}</p>
        <div className="mt-2 border-l-4 border-[#f5b51b] pl-3"><Block name="change_target" values={content} /></div>
      </div>
      <div className="rounded-xl bg-[#f4f2ff] p-3"><Block name="initial_summary" values={content.case} /></div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Block name="main_problem" values={content.case} />
        <Block name="history_impact" values={content.case} />
        <Block name="expectation_change_context" values={content.case} />
        <Block name="health_condition" values={content.case} />
      </div>
    </>
  )
}

/** Tabel di layar lebar; di ponsel tiap baris menjadi kartu supaya tidak perlu digeser ke samping. */
function Facts({ facts }) {
  const cell = 'block sm:table-cell sm:px-3 sm:py-2.5 align-top break-words'
  return (
    <table className="w-full table-fixed text-left text-xs text-[#1e1a34]">
      <thead className="sr-only sm:not-sr-only sm:table-header-group">
        <tr className="sm:bg-[#ede9fe] text-[11px] uppercase text-[#352f55]">
          <th scope="col" className="sm:w-10 px-3 py-2">No</th>
          <th scope="col" className="sm:w-1/4 px-3 py-2">Judul</th>
          <th scope="col" className="px-3 py-2">Isi informasi</th>
          <th scope="col" className="sm:w-28 px-3 py-2">Terungkap pada</th>
        </tr>
      </thead>
      <tbody>
        {facts.map((fact, i) => (
          <tr key={i} className="block sm:table-row border-b border-slate-100 py-2.5 sm:py-0 last:border-0">
            <td className={`${cell} hidden text-slate-500`}>{i + 1}</td>
            <td className={`${cell} font-bold`}>{filled(fact.short_title) ? fact.short_title : <Empty required />}</td>
            <td className={`${cell} leading-relaxed whitespace-pre-line py-1`}>{filled(fact.fact) ? fact.fact : <Empty required />}</td>
            <td className={cell}><Level value={fact.min_disclosure_level} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

function InitialState({ state }) {
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <Tile label="Emosi awal">{filled(state.emotion_type) ? state.emotion_type : <Empty required />}</Tile>
        <Tile label="Keterbukaan awal"><Level value={state.disclosure_level} /></Tile>
        <Tile label="Ambivalensi">{optionLabel(FIELDS.ambivalence_lean, state.ambivalence_lean)}</Tile>
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        <Block name="emotion_cause" values={state} />
        <Block name="disclosure_trigger" values={state} />
      </div>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Points name="reasons_to_change" values={state} tone="bg-emerald-50" />
        <Points name="reasons_to_maintain" values={state} tone="bg-amber-50" />
      </div>
      {state.discord_present ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3">
          <p className="flex items-center gap-1.5 text-xs font-bold text-rose-800 mb-2">
            <span className="material-symbols-outlined !text-[16px]" aria-hidden="true">bolt</span>
            Sesi dimulai dengan ketegangan hubungan
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <Block name="discord_context" values={state} />
            <Block name="discord_response" values={state} />
          </div>
        </div>
      ) : (
        <p className="text-xs text-slate-600">Sesi dimulai tanpa ketegangan hubungan.</p>
      )}
    </>
  )
}

/** Seluruh isian skenario dalam satu halaman, per langkah. */
export default function ScenarioReview({ content, onEdit }) {
  const bodies = {
    persona: <Persona persona={content.persona} />,
    kasus: <Case content={content} />,
    tersembunyi: <Facts facts={content.hidden_facts} />,
    kondisi: <InitialState state={content.initial_state} />,
  }
  return STEPS.slice(0, -1).map((step, i) => (
    <Card key={step.id} step={i} onEdit={onEdit}>{bodies[step.id]}</Card>
  ))
}
