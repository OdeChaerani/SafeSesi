import { useState } from 'react'
import { MITI_MANUAL_URL } from '../../config'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import PageHeader from '../../components/ui/PageHeader'
import Panel from '../../components/ui/Panel'
import Tabs from '../../components/ui/Tabs'
import { PROCESSES, SHORT_SESSION_S, LIMITED_SESSION_S, codeChip } from '../../components/evaluation/evaluationShared'
import { REFERENCE_NOTE } from '../../components/evaluation/SummaryTab'
import { MINA_CODES, MITI_CODES, codeFullName } from '../../utils/mitiCodes'
import { MITI_GLOBALS } from '../../utils/mitiGlobals'

const TABS = [
  { id: 'ringkas', label: 'Ringkasan', icon: 'menu_book' },
  { id: 'kode', label: 'Kode Perilaku', icon: 'format_list_bulleted' },
  { id: 'skor', label: 'Skor & Ukuran', icon: 'bar_chart' },
  { id: 'proses', label: 'Proses MI', icon: 'route' },
]

const MIA_CODES = ['AF', 'SEEK', 'EA']

const CODE_GROUPS = [
  {
    id: 'core',
    title: 'Refleksi, Pertanyaan & Informasi',
    subtitle: 'Perilaku percakapan dasar yang membentuk alur wawancara konselor.',
    tone: 'bg-brand-soft',
    codes: ['CR', 'SR', 'Q', 'GI', 'PWP'],
  },
  {
    id: 'mia',
    title: 'MI-Adherent (MIA) — Sejalan dengan MI',
    subtitle: 'Perilaku yang mendukung kolaborasi, penghargaan, dan otonomi klien.',
    tone: 'bg-emerald-100',
    codes: ['AF', 'SEEK', 'EA'],
  },
  {
    id: 'mina',
    title: 'MI Non-Adherent (MINA) — Tidak sejalan dengan MI',
    subtitle: 'Perilaku yang cenderung memaksa, mengkritik, atau mengambil kendali dari klien.',
    tone: 'bg-pink-soft',
    codes: ['P', 'CONFRONT'],
  },
]

const GLOBAL_PAIRS = [
  {
    key: 'technical_global',
    tone: 'bg-brand-line',
    icon: 'insights',
    formula: '(CCT + SST) / 2',
    cukup: '3',
    baik: '4',
    items: [
      { key: 'cultivating_change_talk', tone: 'bg-brand-line' },
      { key: 'softening_sustain_talk', tone: 'bg-cream' },
    ],
  },
  {
    key: 'relational_global',
    tone: 'bg-pink-soft',
    icon: 'handshake',
    formula: '(Partnership + Empathy) / 2',
    cukup: '3,5',
    baik: '4',
    items: [
      { key: 'partnership', tone: 'bg-pink-soft' },
      { key: 'empathy', tone: 'bg-emerald-100' },
    ],
  },
]

const SUMMARY_RATIOS = [
  {
    name: '%CR (Complex Reflection)',
    formula: 'CR / (SR + CR) × 100%',
    meaning: 'Persentase refleksi kompleks dari seluruh refleksi yang diberikan konselor.',
    cukup: '40%',
    baik: '50%',
    note: 'Bila belum ada refleksi sama sekali (SR + CR = 0), nilai tidak dapat dihitung.',
  },
  {
    name: 'R:Q (Reflection : Question)',
    formula: '(SR + CR) / Q',
    meaning: 'Perbandingan jumlah refleksi terhadap pertanyaan dalam satu sesi.',
    cukup: '1',
    baik: '2',
    note: 'Bila tidak ada pertanyaan (Q = 0), rasio tidak dapat dihitung.',
  },
  {
    name: 'Total MIA',
    formula: 'AF + Seek + Emphasize',
    meaning: 'Jumlah keseluruhan perilaku yang secara eksplisit sejalan dengan semangat MI.',
    note: 'Persuade with Permission (PWP) tidak dihitung ke dalam MIA maupun MINA.',
  },
  {
    name: 'Total MINA',
    formula: 'Persuade + Confront',
    meaning: 'Jumlah perilaku yang tidak sejalan dengan pendekatan MI (membujuk tanpa izin atau mengkonfrontasi).',
    note: 'Semakin sedikit atau nol umumnya lebih selaras dengan prinsip MI.',
  },
]

const PROCESS_BANDS = ['bg-brand-line', 'bg-cream', 'bg-pink-soft', 'bg-emerald-100']

function codeGroupTag(code) {
  if (MIA_CODES.includes(code)) return <Badge variant="success">MIA</Badge>
  if (MINA_CODES.includes(code)) return <Badge variant="danger">MINA</Badge>
  return <Badge variant="neutral">Dasar</Badge>
}

function RingkasanTab({ onJump }) {
  const shortMin = Math.floor(SHORT_SESSION_S / 60)
  const limitedMin = Math.floor(LIMITED_SESSION_S / 60)

  return (
    <div className="flex flex-col gap-4">
      <Panel round="2xl" className="overflow-hidden">
        <div className="bg-brand-line p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <span className="w-11 h-11 shrink-0 rounded-full bg-white text-brand flex items-center justify-center">
              <span className="material-symbols-outlined !text-[22px]" aria-hidden="true">psychology</span>
            </span>
            <div>
              <h2 className="text-base font-bold font-display text-ink">Apa yang dinilai di SafeSesi?</h2>
              <p className="text-xs text-slate-700 mt-0.5 leading-relaxed max-w-2xl">
                Evaluasi otomatis SafeSesi mengacu pada <b>MITI Coding Manual 4.2.1</b> untuk memetakan perilaku konselor di tiap giliran bicara, memberi skor global 1–5, serta mengamati proses MI yang muncul selama sesi.              </p>
            </div>
          </div>
          <Button variant="secondary" size="sm" iconRight="arrow_forward" onClick={() => onJump('kode')} className="shrink-0 self-start sm:self-center">
            Lihat 10 kode
          </Button>
        </div>

        <div className="p-5 grid grid-cols-1 md:grid-cols-3 gap-3">
          <div className="rounded-2xl bg-brand-faint p-4 flex flex-col gap-1.5">
            <span className="text-[11px] font-bold text-brand">1. Kode Perilaku</span>
            <p className="text-xs text-ink font-semibold">Tiap unit ujaran konselor</p>
            <p className="text-xs text-slate-600 leading-relaxed">
              Setiap ucapan konselor dipecah menjadi unit makna lalu diberi satu kode perilaku MITI (seperti refleksi, pertanyaan, atau afirmasi).
            </p>
          </div>
          <div className="rounded-2xl bg-cream p-4 flex flex-col gap-1.5">
            <span className="text-[11px] font-bold text-amber-800">2. Skor Global &amp; Ringkasan</span>
            <p className="text-xs text-ink font-semibold">Gambaran menyeluruh sesi</p>
            <p className="text-xs text-slate-700 leading-relaxed">
              Empat dimensi global dinilai pada skala 1–5 dan digabungkan bersama rasio %CR serta R:Q untuk bahan belajar.
            </p>
          </div>
          <div className="rounded-2xl bg-pink-soft p-4 flex flex-col gap-1.5">
            <span className="text-[11px] font-bold text-rose-800">3. Empat Proses MI</span>
            <p className="text-xs text-ink font-semibold">Alur percakapan konseling</p>
            <p className="text-xs text-slate-700 leading-relaxed">
              Engaging, Focusing, Evoking, dan Planning diamati kemunculannya di transkrip tanpa skor angka dan tidak wajib tercapai semua.
            </p>
          </div>
        </div>
      </Panel>

      <Panel round="2xl" className="p-5 flex flex-col gap-3">
        <div className="flex items-center gap-2">
          <span className="material-symbols-outlined text-brand !text-[20px]" aria-hidden="true">schedule</span>
          <h2 className="text-base font-bold font-display text-ink">Pengaruh durasi sesi terhadap evaluasi</h2>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="rounded-2xl p-4 bg-brand-faint">
            <p className="font-bold text-brand">≤ {shortMin} menit</p>
            <p className="text-slate-700 mt-1 leading-relaxed">
              Hanya kode perilaku yang ditampilkan. Sesi terlalu singkat untuk skor global, proses MI, dan umpan balik mendalam.
            </p>
          </div>
          <div className="rounded-2xl p-4 bg-cream">
            <p className="font-bold text-amber-800">Di bawah {limitedMin} menit</p>
            <p className="text-slate-700 mt-1 leading-relaxed">
              Skor global dan ukuran ringkasan tetap ditampilkan, tetapi perlu dibaca hati-hati karena sampel percakapan masih singkat.
            </p>
          </div>
          <div className="rounded-2xl p-4 bg-emerald-100">
            <p className="font-bold text-emerald-800">≥ {limitedMin} menit</p>
            <p className="text-slate-700 mt-1 leading-relaxed">
              Evaluasi penuh tersedia: kode perilaku, skor global, ukuran ringkasan, proses MI, serta contoh respons alternatif.
            </p>
          </div>
        </div>
        <p className="flex items-start gap-1.5 text-[11px] text-slate-600">
          <span className="material-symbols-outlined !text-[15px] text-brand shrink-0 mt-0.5" aria-hidden="true">info</span>
          <span>{REFERENCE_NOTE} Evaluasi otomatis tidak menggantikan penilaian dosen dan bukan alat diagnosis.</span>
        </p>
      </Panel>
    </div>
  )
}

function KodeTab() {
  return (
    <div className="flex flex-col gap-4">
      {CODE_GROUPS.map((group) => (
        <Panel key={group.id} round="2xl" className="overflow-hidden">
          <div className={`${group.tone} px-5 py-4`}>
            <h2 className="text-sm md:text-base font-bold font-display text-ink">{group.title}</h2>
            <p className="text-xs text-slate-700 mt-0.5">{group.subtitle}</p>
          </div>
          <ul className="divide-y divide-slate-100">
            {group.codes.map((code) => {
              const meta = MITI_CODES[code]
              return (
                <li key={code} className="p-4 flex flex-col sm:flex-row sm:items-start gap-3">
                  <div className="flex items-center gap-2 sm:w-56 shrink-0">
                    <span className={`inline-block whitespace-nowrap rounded-md px-2.5 py-1 text-xs font-bold ${codeChip(code)}`}>
                      {meta.label}
                    </span>
                    {codeGroupTag(code)}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-ink">{codeFullName(code)}</p>
                    <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">{meta.info}</p>
                  </div>
                </li>
              )
            })}
          </ul>
        </Panel>
      ))}
    </div>
  )
}

function SkorTab() {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {GLOBAL_PAIRS.map((pair) => {
          const globalMeta = MITI_GLOBALS[pair.key]
          return (
            <Panel key={pair.key} round="2xl" className="overflow-hidden flex flex-col">
              <div className={`${pair.tone} p-4 flex items-center justify-between gap-3`}>
                <div className="flex items-center gap-3">
                  <span className="w-10 h-10 shrink-0 rounded-full bg-white text-brand flex items-center justify-center">
                    <span className="material-symbols-outlined !text-[20px]" aria-hidden="true">{pair.icon}</span>
                  </span>
                  <div>
                    <h2 className="text-sm font-bold font-display text-ink">{globalMeta.name}</h2>
                    <p className="text-[11px] text-slate-700">{globalMeta.description}</p>
                  </div>
                </div>
                <span className="rounded-full bg-white px-3 py-1 text-[11px] font-bold text-ink shrink-0">
                  {pair.formula}
                </span>
              </div>
              <div className="p-4 flex flex-col gap-3 flex-1">
                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="rounded-full bg-brand-soft px-2.5 py-1 font-semibold text-ink">
                    Acuan cukup: ≥ {pair.cukup}
                  </span>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-1 font-semibold text-emerald-900">
                    Acuan baik: ≥ {pair.baik}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {pair.items.map(({ key, tone }) => {
                    const meta = MITI_GLOBALS[key]
                    return (
                      <div key={key} className={`rounded-2xl p-3.5 ${tone}`}>
                        <p className="text-xs font-bold text-ink">
                          {meta.name}
                          {meta.short ? ` (${meta.short})` : ''}
                        </p>
                        <p className="text-[11px] text-slate-700 mt-1 leading-relaxed">{meta.description}</p>
                        <p className="text-[10px] font-semibold text-slate-600 mt-2">Skala penilaian: 1 – 5</p>
                      </div>
                    )
                  })}
                </div>
              </div>
            </Panel>
          )
        })}
      </div>

      <Panel round="2xl" className="p-5 flex flex-col gap-3">
        <div>
          <h2 className="text-base font-bold font-display text-ink">Ukuran Ringkasan (Summary Measures)</h2>
          <p className="text-xs text-slate-600 mt-0.5">Dihitung otomatis dari frekuensi kode perilaku pada seluruh sesi.</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {SUMMARY_RATIOS.map((item) => (
            <div key={item.name} className="rounded-2xl border border-slate-200 p-4 flex flex-col gap-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-sm font-bold text-ink">{item.name}</h3>
                <span className="rounded-full bg-brand-soft px-2.5 py-0.5 text-[11px] font-semibold text-brand">
                  {item.formula}
                </span>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed">{item.meaning}</p>
              {item.cukup && (
                <div className="flex flex-wrap gap-2 text-[11px]">
                  <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-semibold text-ink">Cukup: ≥ {item.cukup}</span>
                  <span className="rounded-full bg-emerald-100 px-2.5 py-0.5 font-semibold text-emerald-900">Baik: ≥ {item.baik}</span>
                </div>
              )}
              <p className="text-[11px] text-slate-500">{item.note}</p>
            </div>
          ))}
        </div>
      </Panel>
    </div>
  )
}

function ProsesTab() {
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        {Object.entries(PROCESSES).map(([key, meta], index) => (
          <Panel key={key} round="2xl" className="overflow-hidden flex flex-col">
            <div className={`${PROCESS_BANDS[index]} p-4 flex items-center gap-3`}>
              <span className="w-11 h-11 shrink-0 rounded-full bg-white text-brand flex items-center justify-center">
                <span className="material-symbols-outlined !text-[22px]" aria-hidden="true">{meta.icon}</span>
              </span>
              <div>
                <span className="text-[10px] font-bold uppercase tracking-wide text-slate-700">Proses {index + 1}</span>
                <h2 className="text-sm font-bold font-display text-ink">{meta.name}</h2>
              </div>
            </div>
            <div className="p-4 text-xs text-slate-600 leading-relaxed">
              {meta.info}. Pengamat mencatat rentang giliran di transkrip ketika proses ini tampak berlangsung secara alami.
            </div>
          </Panel>
        ))}
      </div>

      <Panel round="2xl" className="p-4 flex items-start gap-2.5 bg-brand-faint border-brand-line">
        <span className="material-symbols-outlined text-brand !text-[20px] shrink-0 mt-0.5" aria-hidden="true">tips_and_updates</span>
        <div className="text-xs text-slate-700 leading-relaxed">
          <b>Catatan penting:</b> Keempat proses MI di atas bukan urutan kaku yang harus selalu tuntas sampai <i>Planning</i> dalam satu sesi. Jika klien belum siap atau sesi berfokus pada membangun hubungan dan menggali ambivalensi, hal itu tetap wajar.
        </div>
      </Panel>
    </div>
  )
}

export default function MitiGuidePage({ isLecturer = false }) {
  const [tab, setTab] = useState('ringkas')

  return (
    <div className="flex flex-col gap-4 w-full">
      <div data-tour="miti-header">
        <PageHeader
          title="Panduan MITI 4.2.1"
          action={
            <div className="flex flex-wrap items-center gap-2">
              {/* Membuka manual resmi MITI 4.2.1 (PDF) di tab baru. */}
              <a
                href={MITI_MANUAL_URL}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex cursor-pointer items-center justify-center gap-1 rounded-full bg-brand px-3.5 py-1.5 text-xs font-bold text-white shadow-xs transition-all hover:bg-brand-deep active:scale-95 focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2 outline-none"
              >
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">menu_book</span>
                Acuan Evaluasi SafeSesi
                <span className="material-symbols-outlined text-[16px]" aria-hidden="true">open_in_new</span>
                <span className="sr-only">(manual MITI 4.2.1, PDF, tab baru)</span>
              </a>
              {!isLecturer && (
                <Button to="/latihan-mandiri" size="sm" iconRight="arrow_forward">
                  Mulai latihan
                </Button>
              )}
            </div>
          }
        >
          Referensi ringkas kode perilaku, skor global, ukuran ringkasan, dan empat proses Motivational Interviewing.
        </PageHeader>
      </div>

      <div data-tour="miti-tabs">
        <Tabs
          items={TABS}
          value={tab}
          onChange={setTab}
          label="Bagian panduan MITI"
          stretch
          className="bg-white rounded-full shadow-xs border border-slate-200"
        />
      </div>

      <div data-tour="miti-content" className="ss-fade-in">
        {tab === 'ringkas' && <RingkasanTab onJump={setTab} />}
        {tab === 'kode' && <KodeTab />}
        {tab === 'skor' && <SkorTab />}
        {tab === 'proses' && <ProsesTab />}
      </div>
    </div>
  )
}
