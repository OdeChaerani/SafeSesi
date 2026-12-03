import { Fragment, createContext, useCallback, useContext, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { avatarThumb } from '../components/simulation/avatarModels'
import Avatar from '../components/ui/Avatar'
import BackLink from '../components/ui/BackLink'
import Badge from '../components/ui/Badge'
import Button from '../components/ui/Button'
import CountUp from '../components/ui/CountUp'
import { getEvaluation, requestEvaluation } from '../services/evaluations'
import { getReviews } from '../services/lecturer'
import { getSession, listSessions } from '../services/sessions'
import { ErrorState } from '../components/dashboard/SectionState'
import AttemptSwitcher from '../components/history/AttemptSwitcher'
import { StatusBadge } from '../components/history/SessionRow'
import TurnMeta from '../components/session/TurnMeta'
import { EvidenceProvider, TurnChips, TurnText } from '../components/evaluation/Evidence'
import InfoPopover from '../components/evaluation/InfoPopover'
import ThresholdBar from '../components/evaluation/ThresholdBar'
import Card, { EmptyNote } from '../components/evaluation/Card'
import ExpressionBadge from '../components/evaluation/ExpressionBadge'
import VocalTab from '../components/evaluation/VocalTab'
import ReviewPanel, { StudentNotes } from '../components/lecturer/ReviewPanel'
import { useRequest } from '../hooks/useRequest'
import { formatDateTime } from '../utils/format'
import { expressionByTurn, voiceByTurn } from '../utils/observationView'
import { getObservations } from '../services/sessions'
import { numberSessions } from '../utils/sessionNumbers'
import { buildTurnLabels, labelFor } from '../utils/turnLabels'
import { MINA_CODES, MITI_CODES, codeFullName, codeLabel } from '../utils/mitiCodes'
import { MITI_GLOBALS } from '../utils/mitiGlobals'
import { groupProcesses, seenSpans, transcriptNotes, turnsByCode } from '../utils/evaluationView'

const POLL_MS = 3000
const SHORT_SESSION_S = 300
const LIMITED_SESSION_S = 600

const PROCESSES = {
  engaging: { name: 'Engaging', icon: 'handshake', info: 'Membangun hubungan' },
  focusing: { name: 'Focusing', icon: 'center_focus_strong', info: 'Menentukan arah bersama' },
  evoking: { name: 'Evoking', icon: 'emoji_objects', info: 'Menggali alasan berubah' },
  planning: { name: 'Planning', icon: 'checklist', info: 'Menyusun langkah' },
}

const TABS = [
  { id: 'ringkasan', label: 'Ringkasan', icon: 'dashboard' },
  { id: 'miti', label: 'Detail MITI', icon: 'bar_chart' },
  { id: 'proses', label: 'Proses MI', icon: 'route' },
  { id: 'vokal', label: 'Suara & wajah', icon: 'graphic_eq' },
  { id: 'transkrip', label: 'Transkrip', icon: 'forum' },
]

const num = (v) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 })
// Tanpa pembulatan: 4 menit 55 detik tidak boleh terbaca "5 menit" di dekat batas penilaian.
const minutes = (s) => {
  if (s == null) return '-'
  if (s < 60) return `${s} detik`
  return s % 60 ? `${Math.floor(s / 60)} menit ${s % 60} detik` : `${s / 60} menit`
}

// Sesi beserta nomor dan nama kelasnya. Riwayat hanya pelengkap: bila gagal, halaman tetap tampil.
async function loadSession(sessionId) {
  const session = await getSession(sessionId)
  const type = session.class_id ? 'class' : 'independent'
  const history = await listSessions({ limit: 100, scenarioId: session.scenario.id, type }).catch(() => null)
  const sameContext = history?.items.filter((item) => item.class_id === session.class_id) ?? []
  // Nomor hanya benar bila semua sesi skenario ini termuat.
  const exact = Boolean(history) && history.total <= history.items.length
  const siblings = numberSessions(sameContext)
  return { session, siblings, exact, record: siblings.find((item) => item.id === session.id) }
}

// --- Komponen kecil -----------------------------------------------------------------------

function CodeChip({ code }) {
  const c = MITI_CODES[code]
  return (
    <span className="relative group inline-flex">
      <button type="button" className="cursor-help rounded-full transition-transform duration-150 hover:scale-110 active:scale-95 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5b51b]" aria-label={`${codeFullName(code)}. ${c.info}`}>
        <Badge variant="primary">{c.label}</Badge>
      </button>
      <span
        role="tooltip"
        className="pointer-events-none absolute left-0 top-full mt-1 z-20 w-56 rounded-lg bg-[#1e1a34] text-white text-[11px] leading-snug px-2.5 py-1.5 shadow-lg opacity-0 translate-y-1 group-hover:opacity-100 group-hover:translate-y-0 group-focus-within:opacity-100 group-focus-within:translate-y-0 transition-all duration-150"
      >
        <b>{c.name}</b> · {c.info}
      </span>
    </span>
  )
}

// Istilah bergaris titik-titik: artinya muncul saat disorot kursor atau difokus (keyboard, ketuk).
function Term({ meaning, children }) {
  const [alignRight, setAlignRight] = useState(false)
  const place = (e) => setAlignRight(e.currentTarget.getBoundingClientRect().left + 220 > document.documentElement.clientWidth)
  return (
    <span className="relative group/term inline-block" onPointerEnter={place} onFocus={place}>
      <button type="button" className="cursor-help text-left underline decoration-dotted underline-offset-4 rounded focus:outline-none focus-visible:ring-2 focus-visible:ring-[#f5b51b]">
        {children}
        <span className="sr-only">: {meaning}</span>
      </button>
      <span
        aria-hidden="true"
        className={`${alignRight ? 'right-0' : 'left-0'} pointer-events-none absolute top-full mt-1.5 z-30 w-52 text-left rounded-lg bg-[#1e1a34] text-white text-[11px] font-medium normal-case tracking-normal leading-snug px-2.5 py-1.5 shadow-lg opacity-0 translate-y-1 group-hover/term:opacity-100 group-hover/term:translate-y-0 group-focus-within/term:opacity-100 group-focus-within/term:translate-y-0 transition-all duration-150`}
      >
        {meaning}
      </span>
    </span>
  )
}

// end: tombol tetap di kanan saat isinya terbuka (dipakai di bawah gelembung chatmu).
function Reason({ children, label = 'Lihat alasan', end = false }) {
  return (
    <details className="group text-xs text-[#1e1a34]">
      <summary className={`cursor-pointer list-none text-[#352f55] font-semibold flex items-center gap-0.5 select-none w-fit hover:text-[#1e1a34] transition-colors ${end ? 'ml-auto' : ''}`}>
        <span className="material-symbols-outlined text-[16px] group-open:rotate-90 transition-transform">chevron_right</span>
        {label}
      </summary>
      <div className="ss-fade-in mt-2 leading-relaxed text-[#475569]">{children}</div>
    </details>
  )
}

// Peta { turn_no: 'K04' | 'C04' } sesi ini, sama dengan label di detail riwayat.
const TurnLabels = createContext({})

// Isi yang dijanjikan harus sama dengan aturan durasi evaluator (sesi 5 menit atau kurang: kode perilaku saja).
const RESULTS = [
  { icon: 'label', title: 'Kode perilaku', info: 'Jenis tiap ucapanmu' },
  { icon: 'insights', title: 'Skor global', info: 'Empat skor, skala 1–5', long: true },
  { icon: 'lightbulb', title: 'Umpan balik', info: 'Kekuatan dan contoh respons', long: true },
  { icon: 'route', title: 'Proses MI', info: 'Yang terlihat di percakapan', long: true },
]

function ReadyPanel({ seconds, onRun, busy }) {
  const short = seconds != null && seconds <= SHORT_SESSION_S
  return (
    <section className="ss-fade-up bg-white rounded-xl p-4 shadow-xs border border-slate-100 flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-[#1e1a34]">Sesi ini belum dinilai</h2>
          <p className="text-xs text-slate-600">Penilaian memakai MITI dan hanya sebagai bahan latihan.</p>
        </div>
        <Button icon="play_arrow" loading={busy} onClick={onRun} className="min-h-10">
          {busy ? 'Memulai...' : 'Jalankan evaluasi'}
        </Button>
      </div>
      <ul className="grid grid-cols-2 lg:grid-cols-4 gap-2">
        {RESULTS.map(({ icon, title, info, long }, index) => {
          const off = short && long
          return (
            <li
              key={title}
              style={{ animationDelay: `${index * 70}ms` }}
              className={`ss-fade-up rounded-xl p-3 flex flex-col gap-1.5 border ${off ? 'border-dashed border-slate-300' : 'ss-lift border-slate-100 bg-[#f0f3ff]'}`}
            >
              <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${off ? 'bg-slate-100 text-slate-500' : 'bg-[#352f55] text-white'}`}>
                <span className="material-symbols-outlined text-[18px]" aria-hidden="true">{icon}</span>
              </span>
              <span className="text-xs font-bold text-[#1e1a34]">{title}</span>
              <span className="text-[11px] text-slate-600">{off ? 'Tidak untuk sesi 5 menit atau kurang' : info}</span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}

// --- Keadaan sebelum hasil tersedia --------------------------------------------------------

function StatusPanel({ evaluation, onRun, busy }) {
  if (evaluation.status === 'running') {
    return (
      <Card>
        <div className="flex flex-col items-center text-center gap-2 py-8" role="status">
          <span className="material-symbols-outlined animate-spin text-[32px] text-[#352f55]">progress_activity</span>
          <h3 className="text-sm font-bold text-[#1e1a34]">Sedang dinilai</h3>
          <p className="text-xs text-[#64748b]">Biasanya butuh 1–2 menit. Halaman ini akan diperbarui sendiri.</p>
        </div>
      </Card>
    )
  }
  return (
    <Card>
      <div role="alert">
        <EmptyNote icon="error" title="Penilaian gagal">{evaluation.error_message || 'Terjadi kendala saat menilai.'}</EmptyNote>
      </div>
      <div className="flex justify-center -mt-4 pb-4">
        <Button icon={busy ? 'hourglass_top' : 'refresh'} onClick={onRun} disabled={busy}>{busy ? 'Memulai...' : 'Coba lagi'}</Button>
      </div>
    </Card>
  )
}

// --- Tab Ringkasan (b, c, d) ---------------------------------------------------------------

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

const REFERENCE_NOTE = 'Acuan cukup/baik merupakan usulan ahli dalam manual MITI 4.2.1, bukan penentu kelulusan.'

// Pengelompokan seperti formulir MITI: tiap nilai gabungan dan dua skor penyusunnya sekolom.
const GLOBAL_GROUPS = [
  { measure: 'technical_global', dimensions: ['cultivating_change_talk', 'softening_sustain_talk'] },
  { measure: 'relational_global', dimensions: ['partnership', 'empathy'] },
]

function EvidenceRow({ label, turnNos }) {
  if (!turnNos?.length) return null
  return (
    <span className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
      <span className="text-[11px] font-semibold text-[#1e1a34]">{label}</span>
      <TurnChips turnNos={turnNos} />
    </span>
  )
}

// Kedua grup satu warna ungu; kuning hanya untuk "di bawah acuan cukup" (ThresholdBar).
function GlobalScore({ score: g }) {
  const meta = MITI_GLOBALS[g.dimension]
  return (
    <div className="rounded-xl p-3 flex flex-col gap-2 bg-[#ede9fe]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 break-words">
          <h3 className="text-xs font-bold text-[#1e1a34]">{meta.name}</h3>
          <p className="text-[11px] leading-snug text-slate-600">{meta.description}</p>
        </div>
        <span className="shrink-0 text-xl font-bold text-[#1e1a34]">{g.score}</span>
      </div>
      <div role="img" aria-label={`Skor ${g.score} dari 5`} className="grid grid-cols-5 gap-1">
        {[1, 2, 3, 4, 5].map((i) => (
          <span key={i} className="h-2 rounded-full bg-white overflow-hidden">
            {i <= g.score && <span className="ss-grow-x block h-full bg-[#5b5480]" style={{ animationDelay: `${i * 90}ms` }} />}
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
      <h2 className="flex items-center gap-2 text-sm font-bold text-[#1e1a34]">
        <span className={`w-8 h-8 rounded-lg flex items-center justify-center ${tone.chip}`}>
          <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">{icon}</span>
        </span>
        {title}
      </h2>
      {items.length === 0 && <p className="text-xs text-slate-700">{empty}</p>}
      <ul className="flex flex-col gap-2">
        {items.map((item, i) => (
          <li key={i} className={`rounded-lg p-3 flex flex-col items-start gap-1 ${tone.item}`}>
            <p className="text-xs leading-relaxed text-[#1e1a34]"><TurnText text={item.content} /></p>
            <p className="text-[11px] italic text-slate-600">“{item.excerpt}”</p>
            <TurnChips turnNos={[item.turn_no, ...(item.evidence_turn_nos ?? [])]} />
          </li>
        ))}
      </ul>
    </section>
  )
}

function SummaryTab({ session, evaluation, isShort }) {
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
              tone={{ box: 'bg-white border-slate-100', chip: 'bg-[#352f55] text-white', item: 'bg-[#f0f3ff]' }}
              items={evaluation.feedback.filter((f) => f.kind === 'strength')}
              empty="Belum terlihat cukup bukti untuk kekuatan tertentu."
            />
            <FeedbackColumn
              title="Bisa dikembangkan"
              icon="trending_up"
              tone={{ box: 'bg-white border-slate-100', chip: 'bg-[#f5b51b] text-[#1e1a34]', item: 'bg-amber-50' }}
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

// Warna tema saja; merah muda hanya menandai perilaku yang tidak sejalan dengan MI.
const codeChip = (code) => (MINA_CODES.includes(code) ? 'bg-rose-100 text-rose-800' : 'bg-[#ede9fe] text-[#352f55]')

/** empty: kalimat pengganti saat nilai tidak dapat dihitung. scale: batang acuan (tanpa ini: angka saja). */
function MeasureCard({ label, name, meaning, description, measure, display = num, formula, note, empty, scale, delay }) {
  return (
    <div style={{ animationDelay: `${delay}ms` }} className="ss-fade-up bg-white rounded-xl p-4 shadow-xs border border-slate-100 flex flex-col items-start gap-2">
      {label && <h3 className="text-[10px] font-bold uppercase tracking-wide text-slate-600">{label}</h3>}
      <div className="flex flex-wrap items-baseline gap-x-2 text-[#1e1a34]">
        {meaning ? <span className="text-base font-bold"><Term meaning={meaning}>{name}</Term></span> : <h3 className="text-base font-bold">{name}</h3>}
        {measure.value != null && (
          <span className="text-3xl font-bold text-[#352f55]"><CountUp value={measure.value} format={display} /></span>
        )}
      </div>
      {description && <p className="-mt-1.5 text-[11px] leading-snug text-slate-600">{description}</p>}
      {measure.value == null ? (
        <p className="bg-amber-50 rounded-md px-2 py-1.5 text-xs font-semibold text-[#1e1a34]">{empty}</p>
      ) : (
        <>
          <div className="bg-[#f0f3ff] rounded-md px-2 py-1 text-[11px] font-semibold text-[#1e1a34]">{formula}</div>
          {scale && <ThresholdBar name={name} value={measure.value} thresholds={measure.reference_thresholds} {...scale} />}
        </>
      )}
      {note && <div className="text-[11px] leading-relaxed text-slate-600">{note}</div>}
    </div>
  )
}

function CodeTable({ frequencies, codesByTurn }) {
  const total = Object.keys(MITI_CODES).reduce((sum, code) => sum + (frequencies[code] || 0), 0)
  const turnsOf = turnsByCode(codesByTurn)
  const [open, setOpen] = useState({})
  return (
    <Card
      title="Frekuensi kode perilaku"
      subtitle="Berdasarkan MITI Coding Manual 4.2.1"
      icon="format_list_bulleted"
      action={<Badge variant="neutral">Total {total} perilaku dikodekan</Badge>}
    >
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-[#e4e8f8] text-[11px] text-slate-700">
            <tr>
              <th scope="col" className="rounded-l-lg px-3 py-2 font-bold">Kode</th>
              <th scope="col" className="px-3 py-2 font-bold">Nama lengkap</th>
              <th scope="col" className="hidden md:table-cell px-3 py-2 font-bold">Keterangan singkat</th>
              <th scope="col" className="rounded-r-lg px-3 py-2 font-bold text-center">Jumlah</th>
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
                    <td className="px-3 py-2.5 font-semibold text-[#1e1a34]">{codeFullName(code)}</td>
                    <td className="hidden md:table-cell px-3 py-2.5 text-slate-600">{meta.info}</td>
                    <td className="px-3 py-2.5 text-center">
                      {n ? (
                        <button
                          type="button"
                          aria-expanded={expanded}
                          aria-controls={`giliran-kode-${code}`}
                          aria-label={`${n} ${codeLabel(code)}. ${expanded ? 'Sembunyikan' : 'Tampilkan'} giliran`}
                          onClick={() => setOpen((o) => ({ ...o, [code]: !o[code] }))}
                          className="inline-flex min-h-7 items-center gap-0.5 rounded-full bg-[#ede9fe] pl-2.5 pr-1 font-bold text-[#1e1a34] cursor-pointer hover:bg-[#ddd6fe] focus-visible:ring-2 focus-visible:ring-[#352f55] outline-none"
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
                      <td colSpan={4} className="px-3 pb-2.5 pt-0">
                        <p className="text-[11px] text-slate-600">Dihitung di giliran (satu kali per volley):</p>
                        <div className="mt-1">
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
        <EmptyNote icon="lightbulb" title="Belum ada contoh">Belum ada contoh respons untuk sesi ini.</EmptyNote>
      </Card>
    )
  }
  return (
    <>
      <p className="text-[11px] text-[#d3daea]">Contoh untuk belajar, bukan satu-satunya jawaban benar.</p>
      {items.map((f, i) => {
        const client = clientAfter(f.turn_no)
        const codes = codesOf(f.turn_no)
        return (
          <article
            key={i}
            style={{ animationDelay: `${i * 80}ms` }}
            className="group/alt ss-fade-up bg-white rounded-xl p-4 shadow-xs flex flex-col gap-3"
          >
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="w-7 h-7 rounded-full bg-[#352f55] text-white text-xs font-bold flex items-center justify-center" aria-hidden="true">{i + 1}</span>
                {codes.map((u) => <CodeChip key={u.unit_no} code={u.code} />)}
              </div>
              <TurnChips turnNos={[f.turn_no, ...(f.evidence_turn_nos ?? [])]} />
            </div>
            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] gap-3 items-stretch">
              <div className="bg-[#ede9fe] rounded-xl p-3">
                <span className="text-[10px] font-bold uppercase tracking-wide text-[#352f55]">Ucapanmu</span>
                <p className="text-sm text-[#1e1a34] mt-1">“{f.excerpt}”</p>
                {client && <p className="text-xs text-slate-700 mt-2 border-t border-[#352f55]/15 pt-2">Klien: “{client.content}”</p>}
              </div>
              <span className="material-symbols-outlined self-center justify-self-center w-9 h-9 rounded-full bg-[#352f55] text-white !text-[20px] !flex items-center justify-center rotate-90 md:rotate-0 transition-transform md:group-hover/alt:translate-x-1" aria-hidden="true">arrow_forward</span>
              <div className="bg-amber-50 border border-[#f5b51b]/50 rounded-xl p-3">
                <span className="text-[10px] font-bold uppercase tracking-wide text-amber-800">Bisa dicoba</span>
                <p className="text-sm font-semibold text-[#1e1a34] mt-1">“{f.content}”</p>
              </div>
            </div>
            {f.explanation && (
              <p className="flex gap-2 text-xs text-[#1e1a34] leading-relaxed bg-[#f0f3ff] rounded-lg p-2.5">
                <span className="material-symbols-outlined !text-[16px] text-[#352f55]" aria-hidden="true">tips_and_updates</span>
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

function MitiTab({ evaluation, turns, isShort }) {
  const sm = evaluation.summary_measures
  const cr = sm.pct_complex_reflection
  const rq = sm.reflection_question_ratio
  const reflections = rq.counts.SR + rq.counts.CR
  const sum = (counts) => Object.entries(counts).map(([code, n]) => `${codeLabel(code)} ${n}`).join(' + ')
  return (
    <>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <MeasureCard
          label="Complex Reflection" meaning="Persentase refleksi kompleks (CR) dari semua refleksi." name="%CR" measure={cr} display={(v) => `${num(v)}%`} delay={0}
          formula={`CR ${cr.counts.CR} dari ${reflections} refleksi (SR+CR)`}
          empty="Belum ada refleksi — tidak dapat dihitung"
          scale={{ min: 0, max: 100, unit: '%' }}
        />
        <MeasureCard
          label="Reflection : Question" meaning="Jumlah refleksi untuk tiap pertanyaan." name="R:Q" measure={rq} delay={60}
          formula={`${reflections} refleksi · ${rq.counts.Q} pertanyaan`}
          empty={`Refleksi (SR+CR): ${reflections} · Pertanyaan (Q): ${rq.counts.Q} — rasio tidak dapat dihitung`}
          // shortcut: skala berhenti di 3; rasio yang lebih besar tampil penuh, angkanya tetap benar.
          scale={{ min: 0, max: 3 }}
        />
        <MeasureCard meaning="MI-Adherent: jumlah perilaku yang sejalan dengan MI." label="MI-Adherent" name="Total MIA" measure={sm.total_mia} delay={120} formula={sum(sm.total_mia.counts)} note="Affirm, Seeking Collaboration, dan Emphasizing Autonomy." />
        <MeasureCard meaning="MI Non-Adherent: jumlah perilaku yang tidak sejalan dengan MI." label="MI Non-Adherent" name="Total MINA" measure={sm.total_mina} delay={180} formula={sum(sm.total_mina.counts)} note="Persuade (tanpa izin) dan Confront." />
      </div>
      <p className="text-[11px] text-[#d3daea]">{REFERENCE_NOTE}</p>
      <CodeTable frequencies={evaluation.frequencies} codesByTurn={evaluation.codes_by_turn} />
      {!isShort && (
        <>
          <h2 className="mt-2 text-sm font-bold text-white">Contoh respons lain</h2>
          <AlternativesCard evaluation={evaluation} turns={turns} />
        </>
      )}
    </>
  )
}

// --- Tab Transkrip (g) ---------------------------------------------------------------------

// Hanya isi percakapan dan kode MITI. Kondisi klien dan informasi tersembunyi tidak pernah dikirim ke mahasiswa.
function TranscriptTab({ sessionId, evaluation, turns, clientName, focusTurn, onOpenTurn }) {
  const labels = useContext(TurnLabels)
  // Ekspresi wajah dan suara per giliran konselor; bila pengamatan tidak bisa dimuat, transkrip tetap tampil tanpa keduanya.
  const loadObserved = useCallback(
    () => getObservations(sessionId).then((o) => ({ face: expressionByTurn(o.face), voice: voiceByTurn(o.vocal) })).catch(() => ({ face: {}, voice: {} })),
    [sessionId],
  )
  const { data: observed } = useRequest(loadObserved)
  const [showCodes, setShowCodes] = useState(true)
  useEffect(() => {
    if (focusTurn) document.getElementById(`giliran-${focusTurn}`)?.scrollIntoView({ block: 'center' })
  }, [focusTurn])
  const codesByTurn = Object.fromEntries((evaluation?.codes_by_turn ?? []).map((t) => [t.turn_no, t.codes]))
  const notes = transcriptNotes(evaluation)
  if (turns.length === 0) {
    return (
      <Card>
        <EmptyNote icon="speaker_notes_off" title="Tanpa percakapan">Belum ada giliran yang tersimpan pada sesi ini.</EmptyNote>
      </Card>
    )
  }
  return (
    <Card
      title={`Transkrip percakapan · ${turns.length} giliran`}
      icon="forum"
      action={
        evaluation && (
          <label className="min-h-8 flex items-center gap-2 text-xs font-semibold text-[#1e1a34] cursor-pointer">
            Tampilkan kode MITI
            <input type="checkbox" role="switch" checked={showCodes} onChange={(e) => setShowCodes(e.target.checked)} className="peer sr-only" />
            <span
              aria-hidden="true"
              className="relative w-9 h-5 rounded-full bg-slate-300 transition-colors peer-checked:bg-[#352f55] peer-focus-visible:ring-2 peer-focus-visible:ring-[#f5b51b] after:absolute after:top-0.5 after:left-0.5 after:w-4 after:h-4 after:rounded-full after:bg-white after:transition-transform peer-checked:after:translate-x-4"
            />
          </label>
        )
      }
    >
      <ol className="flex flex-col gap-4">
        {turns.map((t, idx) => {
          const mine = t.speaker === 'counselor'
          const codes = codesByTurn[t.turn_no] || []
          const uncounted = notes.uncounted[t.turn_no] || []
          const head = notes.volleyHead[t.turn_no]
          const alternatives = notes.alternatives[t.turn_no] ?? []
          const face = observed?.face[t.turn_no]
          const voice = observed?.voice[t.turn_no]
          return (
            <li
              key={t.turn_no}
              id={`giliran-${t.turn_no}`}
              style={{ animationDelay: focusTurn ? '0ms' : `${Math.min(idx * 40, 600)}ms` }}
              className={`${focusTurn === t.turn_no ? 'ss-flash rounded-xl' : 'ss-fade-up'} flex flex-col gap-1 max-w-[85%] md:max-w-[70%] ${mine ? 'self-end items-end' : 'self-start items-start'}`}
            >
              <TurnMeta turn={t} label={labelFor(labels, t.turn_no)} name={mine ? 'Kamu' : clientName} />
              <div
                className={`rounded-2xl px-4 py-2.5 flex flex-col gap-2 ${
                  mine ? 'bg-[#5b5480] text-white rounded-tr-sm' : 'bg-[#ede9fe] text-[#1e1a34] rounded-tl-sm'
                }`}
              >
                <p className="text-sm leading-relaxed break-words whitespace-pre-wrap">{t.content}</p>
                {mine && ((showCodes && (codes.length > 0 || uncounted.length > 0)) || face || voice) && (
                  <hr className="border-0 border-t border-white/25" />
                )}
                {mine && showCodes && (codes.length > 0 || uncounted.length > 0) && (
                  <ul aria-label="Kode MITI" className="flex flex-wrap justify-end gap-1.5">
                    {codes.map((u) => (
                      <li
                        key={u.unit_no}
                        className={`text-[11px] font-semibold rounded-md px-2 py-0.5 ${MINA_CODES.includes(u.code) ? 'bg-rose-100 text-rose-800' : 'bg-white/15 text-white'}`}
                      >
                        <Term meaning={MITI_CODES[u.code].info}>{codeFullName(u.code)}</Term>
                      </li>
                    ))}
                    {uncounted.map((u) => (
                      <li key={`x${u.unit_no}`} className="text-[11px] rounded-md px-2 py-0.5 border border-dashed border-white/40 text-white/80">
                        <Term meaning={u.note}><s>{codeLabel(u.code)}</s> · tidak dihitung</Term>
                      </li>
                    ))}
                  </ul>
                )}
                {mine && (face || voice) && (
                  <ul aria-label="Pengamatan suara dan wajah" className="flex flex-wrap justify-end gap-1.5">
                    {face && (
                      <li className="text-[11px] rounded-md px-2 py-0.5 bg-white/15 text-white">
                        <ExpressionBadge expression={face.expression} tone="dark" />
                      </li>
                    )}
                    {voice && (
                      <li className="text-[11px] font-semibold rounded-md px-2 py-0.5 bg-white/15 text-white" title="Perbandingan dengan rata-rata suara pada sesi ini; bukan penilaian.">
                        Suara: {voice}
                      </li>
                    )}
                  </ul>
                )}
              </div>
              {mine && showCodes && evaluation && (codes.length > 0 || uncounted.length > 0 ? (
                <Reason end>
                  <ul className="flex flex-col gap-1.5">
                    {codes.map((u) => (
                      <li key={u.unit_no}>
                        <b>{codeLabel(u.code)}</b> · <i>“{u.excerpt}”</i> — <TurnText text={u.reason} />
                        {u.uncertainty_note && <span className="block text-amber-800">Catatan: {u.uncertainty_note}</span>}
                      </li>
                    ))}
                    {uncounted.map((u) => (
                      <li key={`x${u.unit_no}`} className="text-slate-600">
                        <b><s>{codeLabel(u.code)}</s> tidak dihitung</b> · <i>“{u.excerpt}”</i> — {u.note}
                      </li>
                    ))}
                  </ul>
                </Reason>
              ) : head == null && (
                <span className="text-[11px] text-slate-600">Tidak diberi kode</span>
              ))}
              {mine && showCodes && evaluation && head != null && (
                <span className="text-[11px] text-slate-600">
                  Bagian dari volley giliran{' '}
                  <button type="button" onClick={() => onOpenTurn(head)} className="font-semibold text-[#352f55] underline hover:no-underline cursor-pointer">
                    {labelFor(labels, head)}
                  </button>
                  ; kode volley ini dihitung di sana.
                </span>
              )}
              {mine && alternatives.length > 0 && (
                <Reason end label="Contoh respons lain">
                  <ul className="flex flex-col gap-2">
                    {alternatives.map((f, i) => (
                      <li key={i} className="rounded-lg border border-[#f5b51b]/50 bg-amber-50 p-3 text-left">
                        <span className="text-[10px] font-bold uppercase tracking-wide text-amber-800">Bisa dicoba</span>
                        <p className="mt-1 text-sm font-semibold text-[#1e1a34]">“{f.content}”</p>
                        {f.explanation && <p className="mt-1.5"><TurnText text={f.explanation} /></p>}
                      </li>
                    ))}
                  </ul>
                  <p className="mt-1.5 text-[11px] text-slate-600">Contoh untuk belajar, bukan satu-satunya jawaban benar.</p>
                </Reason>
              )}
            </li>
          )
        })}
      </ol>
    </Card>
  )
}

// --- Tab Proses MI dan Suara & wajah (h, i) -----------------------------------------------------------------

function ProcessTab({ processes, turns, isShort }) {
  const byName = groupProcesses(processes)
  if (isShort) {
    return (
      <Card>
        <EmptyNote icon="schedule" title="Tidak diamati">Sesi 5 menit atau kurang terlalu pendek untuk mengamati proses MI.</EmptyNote>
      </Card>
    )
  }
  return (
    <>
      <p className="text-[11px] text-[#d3daea]">Proses MI yang terlihat. Tanpa skor, dan bukan tahap wajib.</p>
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-start">
        {Object.entries(PROCESSES).map(([key, meta], index) => {
          const spans = seenSpans(byName[key])
          const seen = spans.length > 0
          return (
            <article key={key} style={{ animationDelay: `${index * 70}ms` }} className="ss-fade-up bg-white rounded-xl overflow-hidden shadow-xs flex flex-col">
              <div className={`relative overflow-hidden p-3.5 flex items-center gap-3 ${seen ? 'bg-[#352f55] text-white' : 'bg-slate-100 text-slate-700'}`}>
                <span className="absolute -right-4 -top-6 w-20 h-20 rounded-full bg-white/20" aria-hidden="true" />
                <span className="w-10 h-10 shrink-0 rounded-xl bg-white/25 flex items-center justify-center">
                  <span className="material-symbols-outlined !text-[22px]" aria-hidden="true">{meta.icon}</span>
                </span>
                <div className="relative">
                  <h3 className="font-bold text-sm">{meta.name}</h3>
                  <p className="text-[11px]">{meta.info}</p>
                </div>
              </div>
              {seen ? (
                <ul className="flex flex-col divide-y divide-slate-100">
                  {spans.map((p, i) => (
                    <li key={i} className="p-3.5 flex flex-col items-start gap-2.5">
                      <p className="text-xs leading-relaxed text-[#1e1a34]"><TurnText text={p.reason} /></p>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="flex items-center gap-1 text-[11px] font-semibold text-slate-600">
                          <span className="material-symbols-outlined !text-[16px] text-[#352f55]" aria-hidden="true">check_circle</span>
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

export default function EvaluationPage({ isLecturer = false }) {
  const { sessionId } = useParams()
  // key: pindah ke sesi lain (mis. sesi induk) memulai halaman dengan keadaan bersih.
  return <SessionPage key={sessionId} sessionId={sessionId} isLecturer={isLecturer} />
}

// Detail satu sesi: hasil evaluasi dan transkrip dalam satu halaman.
// Dosen melihat halaman yang sama dengan mahasiswa, tanpa aksi milik mahasiswa, ditambah panel tinjauan.
function SessionPage({ sessionId, isLecturer }) {
  const navigate = useNavigate()
  const load = useCallback(() => loadSession(sessionId), [sessionId])
  const detail = useRequest(load)
  const loadReviews = useCallback(() => getReviews(sessionId), [sessionId])
  const reviews = useRequest(loadReviews)
  const [evaluation, setEvaluation] = useState(null)
  const [notFound, setNotFound] = useState(false)
  const [evaluationError, setEvaluationError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [tab, setTab] = useState('ringkasan')
  const [focusTurn, setFocusTurn] = useState(null) // giliran yang dituju dari tautan bukti
  // Tab yang pernah dibuka tetap terpasang (disembunyikan), jadi lipatan dan daftar yang terbuka tidak hilang.
  const [visited, setVisited] = useState(() => new Set(['ringkasan']))
  const [origin, setOrigin] = useState(null) // { tab, y, anchor }: asal sebelum membuka Transkrip
  const [restore, setRestore] = useState(null)
  const tabsStart = useRef(null)
  const goTo = (id) => {
    setVisited((seen) => new Set(seen).add(id))
    setTab(id)
  }
  const openTurn = (turnNo, anchor) => {
    if (tab !== 'transkrip') setOrigin({ tab, y: window.scrollY, anchor })
    setFocusTurn(turnNo)
    goTo('transkrip')
  }
  const goBack = () => {
    setFocusTurn(null)
    setRestore(origin)
    setOrigin(null)
    goTo(origin.tab)
  }
  useLayoutEffect(() => {
    if (!restore) return
    window.scrollTo({ top: restore.y, behavior: 'instant' })
    restore.anchor?.focus({ preventScroll: true })
  }, [restore])

  const loadEvaluation = useCallback(
    () =>
      getEvaluation(sessionId)
        .then((data) => {
          setEvaluation(data)
          setNotFound(false)
          setEvaluationError(null)
        })
        .catch((err) => {
          // 404 "Evaluasi ... belum dibuat" = belum dijalankan; 404 lain = sesi tidak ada.
          if (err.status === 404 && err.message.startsWith('Evaluasi')) setNotFound(true)
          else setEvaluationError(err.message)
        }),
    [sessionId],
  )

  useEffect(() => {
    loadEvaluation()
  }, [loadEvaluation])

  useEffect(() => {
    if (evaluation?.status !== 'running') return undefined
    const timer = setTimeout(loadEvaluation, POLL_MS)
    return () => clearTimeout(timer)
  }, [evaluation, loadEvaluation])

  const handleRun = async () => {
    setBusy(true)
    setEvaluationError(null)
    try {
      const started = await requestEvaluation(sessionId)
      setNotFound(false)
      // POST hanya mengirim status; detail hasil selalu diambil lewat GET.
      if (started.status === 'completed') await loadEvaluation()
      else setEvaluation(started)
    } catch (err) {
      setEvaluationError(err.message)
    } finally {
      setBusy(false)
    }
  }

  const { session, record, siblings, exact } = detail.data ?? {}
  const ready = session && evaluation?.status === 'completed'
  const seconds = evaluation?.assessed_duration_seconds ?? session?.duration_seconds
  const isShort = ready && seconds != null && seconds <= SHORT_SESSION_S
  const tabs = ready ? TABS : [{ id: 'ringkasan', label: 'Evaluasi', icon: 'analytics' }, TABS.find((t) => t.id === 'transkrip')]
  const classQuery = session?.class_id ? `kelas=${session.class_id}` : ''
  const briefing = (query) => `/latihan-mandiri/${session.scenario.id}/briefing${query ? `?${query}` : ''}`

  // Isi tab pertama selama hasil belum ada.
  const pendingPanel = () => {
    if (session.status !== 'completed') {
      return (
        <Card>
          <EmptyNote icon="pause_circle" title="Sesi belum selesai">Evaluasi tersedia setelah sesi diakhiri.</EmptyNote>
          <div className="flex justify-center -mt-4 pb-4">
            <Button icon="play_circle" onClick={() => navigate(briefing([classQuery, `sesi=${session.id}`].filter(Boolean).join('&')))}>
              Lanjutkan
            </Button>
          </div>
        </Card>
      )
    }
    if (session.turns.length === 0) {
      return (
        <Card>
          <EmptyNote icon="speaker_notes_off" title="Tanpa percakapan">Tidak ada yang bisa dievaluasi pada sesi ini.</EmptyNote>
        </Card>
      )
    }
    if (evaluationError) return <ErrorState message={`Evaluasi belum bisa dimuat. ${evaluationError}`} onRetry={loadEvaluation} />
    if (isLecturer && (notFound || evaluation?.status === 'failed')) {
      return (
        <Card>
          <EmptyNote icon="pending_actions" title={notFound ? 'Belum dievaluasi' : 'Evaluasi gagal'}>
            Transkrip tetap bisa kamu tinjau. Evaluasi dijalankan oleh mahasiswa.
          </EmptyNote>
        </Card>
      )
    }
    if (notFound) return <ReadyPanel seconds={session.duration_seconds} onRun={handleRun} busy={busy} />
    if (evaluation) return <StatusPanel evaluation={evaluation} onRun={handleRun} busy={busy} />
    return <p className="text-sm text-white/80" role="status">Memuat hasil evaluasi...</p>
  }

  const facts = session
    ? [
        ['Waktu mulai', formatDateTime(session.started_at).split(', ').map((line) => <span key={line} className="block">{line}</span>)],
        ['Durasi', minutes(session.duration_seconds)],
        [isLecturer ? 'Giliran mahasiswa' : 'Giliranmu', session.turns.filter((t) => t.speaker === 'counselor').length],
      ]
    : []

  const labels = buildTurnLabels(session?.turns)
  const panel = (id) => (tab === id ? 'flex flex-col gap-3' : 'hidden')

  return (
    <TurnLabels.Provider value={labels}>
    <EvidenceProvider
      turns={session?.turns ?? []}
      labels={labels}
      evaluation={ready ? evaluation : null}
      clientName={session?.scenario.client_name}
      onOpenTranscript={openTurn}
    >
    <div className="flex flex-col gap-3 w-full pb-4">
      <div className="self-start -mb-2"><BackLink to={!isLecturer ? '/riwayat' : session?.class_id ? `/dosen/kelas/${session.class_id}/latihan/${session.scenario.id}` : '/dosen/kelas'}>{isLecturer ? 'Daftar mahasiswa' : 'Riwayat'}</BackLink></div>

      {!session && (detail.error ? (
        <ErrorState message={`Sesi tidak bisa dibuka. ${detail.error.message}`} onRetry={() => { detail.reload(); loadEvaluation() }} />
      ) : (
        <div role="status">
          <span className="sr-only">Memuat sesi</span>
          <span className="ss-skeleton block h-32 rounded-xl" />
        </div>
      ))}

      {session && (
        <header className="ss-fade-up bg-white rounded-xl shadow-xs border border-slate-100 divide-y divide-slate-100">
          <div className="p-4 flex flex-wrap items-center gap-3">
            <Avatar name={session.scenario.client_name} src={avatarThumb(session.scenario.client_avatar_file, session.scenario.client_gender)} className="w-11 h-11 text-sm" />
            <div className="flex-1 min-w-[12rem]">
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-base md:text-lg text-[#1e1a34] font-bold tracking-tight break-words">{session.scenario.title}</h1>
                <StatusBadge status={session.status} evaluationStatus={evaluation?.status ?? 'none'} />
              </div>
              {isLecturer && reviews.data?.student && (
                <p className="text-[11px] text-slate-600">
                  Mahasiswa: <b>{reviews.data.student.name}</b> ({reviews.data.student.npm || 'tanpa NPM'}) · Kelas: <b>{reviews.data.student.class_name}</b>
                </p>
              )}
              {!isLecturer && (session.class_id || (exact && record?.parentNumber)) && (
                <p className="flex flex-wrap gap-x-3 text-[11px] text-slate-600">
                  {session.class_id && <span>Kelas: <b>{record?.class_name || 'Latihan kelas'}</b></span>}
                  {exact && record?.parentNumber && (
                    <Link to={`/evaluasi/${session.parent_session_id}`} className="font-semibold text-[#352f55] underline hover:no-underline">
                      Lanjutan dari Sesi {record.parentNumber}
                    </Link>
                  )}
                </p>
              )}
            </div>
            {!isLecturer && (
              <Button variant="outline" size="sm" icon="replay" className="min-h-9" onClick={() => navigate(briefing(classQuery))}>
                Latih skenario ini lagi
              </Button>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 p-4">
            <div className="flex flex-col gap-3">
              <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1.5 text-xs">
                {[
                  ['Klien', session.scenario.client_name],
                  ['Usia', `${session.scenario.client_age} tahun`],
                  ['Pekerjaan', session.scenario.client_role],
                ].map(([term, value]) => (
                  <Fragment key={term}>
                    <dt className="text-slate-600">{term}</dt>
                    <dd className="font-semibold text-[#1e1a34] break-words">{value}</dd>
                  </Fragment>
                ))}
              </dl>
              <div className="bg-[#ede9fe] rounded-lg p-3">
                <h2 className="text-[10px] font-bold uppercase tracking-wide text-[#352f55]">Target perubahan</h2>
                <p className="mt-1 text-xs leading-relaxed text-[#1e1a34]">{session.scenario.change_target?.trim() || 'Target perubahan belum ditetapkan'}</p>
              </div>
            </div>
            <div className="flex flex-col gap-4">
              {!isLecturer && (
                <dl className="grid grid-cols-2 gap-3">
                  <AttemptSwitcher session={session} sessions={siblings} exact={exact} />
                </dl>
              )}
              <dl className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {facts.map(([term, value]) => (
                  <div key={term}>
                    <dt className="text-[11px] text-slate-600">{term}</dt>
                    <dd className="text-sm font-bold text-[#1e1a34]">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </header>
      )}

      {session && (
        <>
          {/* Tinjauan hanya ada pada sesi kelas; sesi mandiri tidak pernah punya catatan dosen. */}
          {session.class_id && reviews.error && (
            <ErrorState message={`Tinjauan dosen belum bisa dimuat. ${reviews.error.message}`} onRetry={reviews.reload} />
          )}
          {session.class_id && reviews.data && (isLecturer
            ? <ReviewPanel sessionId={session.id} reviews={reviews.data.reviews} onChanged={reviews.reload} />
            : <StudentNotes reviews={reviews.data.reviews} />)}

          {ready && (
            <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-[#d3daea]">
              <span className="material-symbols-outlined !text-[15px]" aria-hidden="true">info</span>
              <span><b>Umpan balik latihan.</b> Bukan nilai akhir, bukan penilaian kompetensi konseling, dan bukan diagnosis. Yang dinilai: seluruh sesi.</span>
            </p>
          )}
          {/* Penanda posisi asli bar tab (bar yang menempel tidak bisa dipakai sebagai patokan). */}
          <div ref={tabsStart} className="-mb-3 scroll-mt-[3.75rem]" />
          <nav className="sticky top-[3.75rem] z-40 bg-white rounded-xl p-1 shadow-md border border-slate-100 flex gap-0.5 overflow-x-auto" role="tablist">
            {tabs.map((t) => (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={tab === t.id}
                onClick={() => {
                  setFocusTurn(null)
                                setOrigin(null)
                  goTo(t.id)
                  // Berpindah tab dari tengah halaman: mulai dari awal isi tab yang baru.
                  if (tabsStart.current.getBoundingClientRect().top < 60) tabsStart.current.scrollIntoView({ behavior: 'instant' })
                }}
                className={`flex-1 min-w-max min-h-9 inline-flex items-center justify-center gap-1.5 text-xs font-semibold px-3 rounded-lg cursor-pointer transition-colors focus-visible:ring-2 focus-visible:ring-[#352f55] focus-visible:ring-inset outline-none ${
                  tab === t.id ? 'bg-[#ede9fe] text-[#1e1a34] !font-bold' : 'text-slate-600 hover:bg-slate-100 hover:text-[#1e1a34]'
                }`}
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">{t.icon}</span>
                {t.label}
              </button>
            ))}
          </nav>


          {visited.has('ringkasan') && (
            <div className={panel('ringkasan')}>
              {ready ? <SummaryTab session={session} evaluation={evaluation} isShort={isShort} /> : pendingPanel()}
            </div>
          )}
          {ready && visited.has('miti') && (
            <div className={panel('miti')}>
              <MitiTab evaluation={evaluation} turns={session.turns} isShort={isShort} />
            </div>
          )}
          {ready && visited.has('proses') && (
            <div className={panel('proses')}>
              <ProcessTab processes={evaluation.processes} turns={session.turns} isShort={isShort} />
            </div>
          )}
          {ready && visited.has('vokal') && (
            <div className={panel('vokal')}>
              <VocalTab sessionId={session.id} turns={session.turns} labels={labels} evaluation={ready ? evaluation : null} />
            </div>
          )}
          {tab === 'transkrip' && (
            <div className="flex flex-col gap-3">
              {origin && (
                <Button variant="outline" size="sm" icon="arrow_back" className="self-start min-h-9" onClick={goBack}>
                  Kembali ke {tabs.find((t) => t.id === origin.tab)?.label}
                </Button>
              )}
              <TranscriptTab
                sessionId={session.id}
                evaluation={ready ? evaluation : null}
                turns={session.turns}
                clientName={session.scenario.client_name}
                focusTurn={focusTurn}
                onOpenTurn={openTurn}
              />
            </div>
          )}
        </>
      )}
    </div>
    </EvidenceProvider>
    </TurnLabels.Provider>
  )
}
