import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { avatarThumb } from '../../utils/avatarModels'
import Avatar from '../../components/ui/Avatar'
import BackLink from '../../components/ui/BackLink'
import Button from '../../components/ui/Button'
import { getEvaluation, requestEvaluation } from '../../services/evaluations'
import { getReviews, listActivitySessions } from '../../services/lecturer'
import { getSession, listSessions } from '../../services/sessions'
import { EmptyState, ErrorState } from '../../components/ui/SectionState'
import AttemptSwitcher from '../../components/history/AttemptSwitcher'
import { DeleteSessionDialog } from '../../components/history/DeleteHistoryDialog'
import { StatusBadge } from '../../components/history/SessionRow'
import { EvidenceProvider } from '../../components/evaluation/Evidence'
import Card from '../../components/evaluation/Card'
import VocalTab from '../../components/evaluation/VocalTab'
import ReviewPanel, { StudentNotes } from '../../components/lecturer/ReviewPanel'
import MitiSheet from '../../components/evaluation/MitiSheet'
import PdfDialog from '../../components/evaluation/PdfDialog'
import Spinner from '../../components/ui/Spinner'
import { PrintContext } from '../../context/printContext'
import { useRequest } from '../../hooks/useRequest'
import { useToasts } from '../../hooks/useToasts'
import { formatDateTime } from '../../utils/format'
import { numberSessions } from '../../utils/sessionNumbers'
import { buildTurnLabels } from '../../utils/turnLabels'
import Tabs from '../../components/ui/Tabs'
import { SHORT_SESSION_S, minutes, TurnLabels } from '../../utils/evaluationShared'
import { ReadyPanel, StatusPanel } from '../../components/evaluation/StatusPanels'
import { SummaryTab } from '../../components/evaluation/SummaryTab'
import { MitiTab } from '../../components/evaluation/MitiTab'
import { TranscriptTab } from '../../components/evaluation/TranscriptTab'
import { ProcessTab } from '../../components/evaluation/ProcessTab'
import HeroBand from '../../components/ui/HeroBand'
import Panel from '../../components/ui/Panel'
import { Bone, HeroSkeleton, SkeletonShell } from '../../components/ui/Skeleton'
const POLL_MS = 3000

const TABS = [
  { id: 'ringkasan', label: 'Ringkasan', icon: 'dashboard' },
  { id: 'miti', label: 'Detail MITI', icon: 'bar_chart' },
  { id: 'proses', label: 'Proses MI', icon: 'route' },
  { id: 'vokal', label: 'Suara & wajah', icon: 'graphic_eq' },
  { id: 'transkrip', label: 'Transkrip', icon: 'forum' },
]

// Sesi beserta nomor dan nama kelasnya. Riwayat hanya pelengkap: bila gagal, halaman tetap tampil.
// Dosen: sesi mahasiswa yang sama pada latihan kelas ini, yaitu sesi yang tampil di halaman aktivitas.
async function studentHistoryForLecturer(session, sessionId) {
  const all = await listActivitySessions(session.class_id, session.scenario.id)
  const studentId = all.find((item) => String(item.id) === String(sessionId))?.student_id
  const items = all.filter((item) => item.student_id === studentId).map((item) => ({ ...item, status: 'completed', started_at: item.ended_at }))
  return { items, total: items.length }
}

async function loadSession(sessionId, isLecturer) {
  const session = await getSession(sessionId)
  const type = session.class_id ? 'class' : 'independent'
  const history = await (isLecturer
    ? session.class_id ? studentHistoryForLecturer(session, sessionId) : Promise.resolve(null)
    : listSessions({ limit: 100, scenarioId: session.scenario.id, type })
  ).catch(() => null)
  const sameContext = history?.items.filter((item) => item.class_id === session.class_id) ?? []
  // Nomor hanya benar bila semua sesi skenario ini termuat.
  const exact = Boolean(history) && history.total <= history.items.length
  const siblings = numberSessions(sameContext)
  return { session, siblings, exact, record: siblings.find((item) => item.id === session.id) }
}

// --- Komponen kecil -----------------------------------------------------------------------

export default function EvaluationPage({ isLecturer = false, user = null }) {
  const { sessionId } = useParams()
  // key: pindah ke sesi lain (mis. sesi induk) memulai halaman dengan keadaan bersih.
  return <SessionPage key={sessionId} sessionId={sessionId} isLecturer={isLecturer} user={user} />
}

// Detail satu sesi: hasil evaluasi dan transkrip dalam satu halaman.
// Dosen melihat halaman yang sama dengan mahasiswa, tanpa aksi milik mahasiswa, ditambah panel tinjauan.
function SessionPage({ sessionId, isLecturer, user }) {
  const navigate = useNavigate()
  const load = useCallback(() => loadSession(sessionId, isLecturer), [sessionId, isLecturer])
  const detail = useRequest(load)
  const loadReviews = useCallback(() => getReviews(sessionId), [sessionId])
  const reviews = useRequest(loadReviews)
  const { addToast } = useToasts()
  const wasRunning = useRef(false)
  const [evaluation, setEvaluation] = useState(null)
  const [notFound, setNotFound] = useState(false)
  const [evaluationError, setEvaluationError] = useState(null)
  const [busy, setBusy] = useState(false)
  // PDF: false, 'short' (lembar MITI satu halaman), atau 'full' (lembar itu lalu semua tab berurutan).
  const [printing, setPrinting] = useState(false)
  const full = printing === 'full'
  const [choosingPdf, setChoosingPdf] = useState(false)
  const [deleting, setDeleting] = useState(false)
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
          // Hanya saat hasil baru muncul setelah ditunggu; membuka evaluasi lama tidak memicu toast.
          if (wasRunning.current && data.status === 'completed') addToast('success', 'Evaluasi selesai.')
          wasRunning.current = data.status === 'running'
          setEvaluation(data)
          setNotFound(false)
          setEvaluationError(null)
        })
        .catch((err) => {
          // 404 "Evaluasi ... belum dibuat" = belum dijalankan; 404 lain = sesi tidak ada.
          if (err.status === 404 && err.message.startsWith('Evaluasi')) setNotFound(true)
          else setEvaluationError(err.message)
        }),
    [sessionId, addToast],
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
      else {
        setEvaluation(started)
        wasRunning.current = started.status === 'running'
        if (started.status === 'running') addToast('warning', 'Evaluasi sedang diproses.')
      }
    } catch (err) {
      setEvaluationError(err.message)
      addToast('error', `Evaluasi gagal dijalankan. ${err.message}`)
    } finally {
      setBusy(false)
    }
  }

  const { session, record, siblings, exact } = detail.data ?? {}
  // Nama pemilik sesi ikut di judul PDF (kepala halaman dan nama berkas) supaya hasil cetak tidak bisa dianggap milik orang lain.
  const ownerName = isLecturer ? reviews.data?.student?.name : user?.name

  // Cetak setelah semua tab terpasang dan datanya (mis. suara) selesai dimuat; "Simpan sebagai PDF" dipilih di dialog cetak.
  // shortcut: menunggu paling lama ~10 detik lalu tetap mencetak; ganti dengan sinyal selesai-muat dari tiap tab bila perlu.
  useEffect(() => {
    if (!printing) return undefined
    const title = document.title
    const root = document.documentElement
    const wasDark = root.classList.contains('dark')
    document.title = `Evaluasi ${session.scenario.title}${ownerName ? ` - ${ownerName}` : ''}${printing === 'short' ? ' (ringkas)' : ''}`
    // Kaki halaman bawaan browser mencetak alamat halaman; ganti sementara ke alamat depan SafeSesi (router tidak ikut berubah).
    const url = window.location.href
    window.history.replaceState(window.history.state, '', '/')
    const scrollY = window.scrollY
    const done = () => setPrinting(false)
    window.addEventListener('afterprint', done)
    let tries = 0
    const timer = setInterval(() => {
      if (document.querySelector('.ss-skeleton') && ++tries < 40) return
      clearInterval(timer)
      root.classList.remove('dark') // PDF selalu terang, apa pun tema layar
      window.print()
    }, 250)
    return () => {
      clearInterval(timer)
      window.removeEventListener('afterprint', done)
      document.title = title
      // Hanya bila belum pindah halaman: menu samping tetap bisa diklik selama PDF disiapkan.
      if (window.location.pathname === '/') window.history.replaceState(window.history.state, '', url)
      root.classList.toggle('dark', wasDark)
      window.scrollTo({ top: scrollY, behavior: 'instant' })
    }
  }, [printing, session, ownerName])

  // Latihan kelas dievaluasi otomatis; ini menutup sesi yang berakhir tanpa lewat tombol Akhiri (mis. tidak aktif).
  const autoRun = useRef(false)
  useEffect(() => {
    if (autoRun.current || !notFound || isLecturer || busy || !session?.class_id || session.status !== 'completed' || session.turns.length === 0) return
    autoRun.current = true
    handleRun()
  })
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
          <EmptyState plain titleAs="h3" icon="pause_circle" title="Sesi belum selesai">Evaluasi tersedia setelah sesi diakhiri.</EmptyState>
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
          <EmptyState plain titleAs="h3" icon="speaker_notes_off" title="Tanpa percakapan">Tidak ada yang bisa dievaluasi pada sesi ini.</EmptyState>
        </Card>
      )
    }
    if (evaluationError) return <ErrorState message={`Evaluasi belum bisa dimuat. ${evaluationError}`} onRetry={loadEvaluation} />
    if (isLecturer && (notFound || evaluation?.status === 'failed')) {
      return (
        <Card>
          <EmptyState plain titleAs="h3" icon="pending_actions" title={notFound ? 'Belum dievaluasi' : 'Evaluasi gagal'}>
            Transkrip tetap bisa ditinjau. Evaluasi latihan kelas berjalan otomatis setelah sesi berakhir.
          </EmptyState>
        </Card>
      )
    }
    if (notFound) return <ReadyPanel seconds={session.duration_seconds} onRun={handleRun} busy={busy} />
    if (evaluation) return <StatusPanel evaluation={evaluation} onRun={handleRun} busy={busy} />
    return <SkeletonShell label="Memuat hasil evaluasi"><Bone className="h-40 rounded-2xl" /><Bone className="h-40 rounded-2xl" /></SkeletonShell>
  }

  const facts = session
    ? [
        ['Waktu mulai', formatDateTime(session.started_at)],
        ['Waktu selesai', session.status === 'completed' && session.ended_at ? formatDateTime(session.ended_at) : 'Belum selesai'],
        ['Durasi', minutes(session.duration_seconds)],
        [isLecturer ? 'Giliran mahasiswa' : 'Giliran bicara', session.turns.filter((t) => t.speaker === 'counselor').length],
      ]
    : []

  const labels = buildTurnLabels(session?.turns)
  // PDF lengkap: tiap tab mulai di halaman baru (ss-print-page), kecuali Ekspresi wajah yang menyambung di halaman Proses MI; di layar hanya tab aktif.
  const panel = (id) => (full ? `flex flex-col gap-3${id === 'vokal' ? '' : ' ss-print-page'}` : tab === id ? 'flex flex-col gap-3' : 'hidden')
  const mounted = (id) => full || visited.has(id)
  const printHead = (id) => full && <h2 className="text-base font-bold font-display text-ink">{id === 'vokal' ? 'Ekspresi wajah' : TABS.find((t) => t.id === id).label}</h2>
  // Tinjauan hanya ada pada sesi kelas; sesi mandiri tidak pernah punya catatan dosen.
  const side = session?.class_id && reviews.data && (isLecturer
    ? <ReviewPanel sessionId={session.id} reviews={reviews.data.reviews} average={reviews.data.score_average} gradedElsewhere={reviews.data.graded_elsewhere} onChanged={reviews.reload} />
    : <StudentNotes reviews={reviews.data.reviews} average={reviews.data.score_average} />)

  return (
    <PrintContext.Provider value={full}>
    <TurnLabels.Provider value={labels}>
    <EvidenceProvider
      turns={session?.turns ?? []}
      labels={labels}
      evaluation={ready ? evaluation : null}
      clientName={session?.scenario.client_name}
      onOpenTranscript={openTurn}
    >
    <div className="flex flex-col gap-3 w-full pb-4">
      <div data-noprint className="self-start -mb-2"><BackLink to={!isLecturer ? '/riwayat' : session?.class_id ? `/dosen/kelas/${session.class_id}/latihan/${session.scenario.id}` : '/dosen/kelas'} /></div>

      {!session && (detail.error ? (
        <ErrorState message={`Sesi tidak bisa dibuka. ${detail.error.message}`} onRetry={() => { detail.reload(); loadEvaluation() }} />
      ) : (
        <SkeletonShell label="Memuat sesi">
          <div className={`grid grid-cols-1 gap-3 ${isLecturer ? 'lg:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]' : ''}`}>
          <HeroSkeleton>
            <div aria-hidden="true" className="grid grid-cols-1 md:grid-cols-2 gap-3 p-4">
              <div className="flex flex-col gap-3 rounded-xl border border-slate-200 p-3.5">
                <Bone className="h-2.5 w-12 rounded" />
                {[0, 1, 2].map((i) => <Bone key={i} className="h-4 rounded" />)}
                <Bone className="h-14 rounded-lg" />
              </div>
              <div className="flex flex-col gap-3 rounded-xl border border-slate-200 p-3.5">
                <Bone className="h-2.5 w-12 rounded" />
                <div className="grid grid-cols-2 gap-3">
                  <Bone className="h-12 rounded-full" />
                  <Bone className="h-12 rounded-full" />
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {[0, 1, 2, 3].map((i) => <Bone key={i} className="h-12 rounded-lg" />)}
                </div>
              </div>
            </div>
          </HeroSkeleton>
          {isLecturer && (
            <div aria-hidden="true" className="hidden flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-4 lg:flex">
              <div className="flex items-center justify-between">
                <Bone className="h-5 w-32 rounded" />
                <Bone className="h-7 w-24 rounded-full" />
              </div>
              <Bone className="h-3 w-full rounded" />
              <Bone className="h-3 w-2/3 rounded" />
              <div className="flex items-center justify-between">
                <Bone className="h-4 w-24 rounded" />
                <Bone className="h-3 w-12 rounded" />
              </div>
              <Bone className="h-10 w-28 rounded-full" />
              <div className="flex items-center justify-between">
                <Bone className="h-4 w-20 rounded" />
                <Bone className="h-3 w-14 rounded" />
              </div>
              <Bone className="h-20 rounded-2xl" />
              <div className="flex gap-2">
                <Bone className="h-10 w-40 rounded-full" />
                <Bone className="h-10 w-32 rounded-full" />
              </div>
              <Bone className="ml-auto h-3 w-16 rounded" />
            </div>
          )}
          </div>
          <Bone className="h-11 rounded-full" />
          <Bone className="h-40 rounded-2xl" />
          <Bone className="h-40 rounded-2xl" />
        </SkeletonShell>
      ))}

      {printing && ready && (
        <MitiSheet
          scenario={session.scenario}
          evaluation={evaluation}
          reviews={reviews.data}
          identity={[
            ['Mahasiswa', ownerName],
            ['NPM', isLecturer ? reviews.data?.student?.npm : user?.npm],
            ['Kelas', isLecturer ? reviews.data?.student?.class_name : session.class_id && (record?.class_name || 'Latihan kelas')],
            ['Coder', 'Evaluator otomatis SafeSesi'],
          ]}
          session={[
            ['Skenario', session.scenario.title],
            ['Percobaan / sesi', exact && record && `${record.attempt} / ${record.number}`],
            ['Waktu mulai', formatDateTime(session.started_at)],
            ['Durasi', minutes(session.duration_seconds)],
          ]}
        />
      )}

      {session && (
        <div data-noprint={printing || undefined} className={`grid grid-cols-1 gap-3 ${side ? 'lg:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]' : ''}`}>
        <Panel as="header" round="2xl" data-tour="evaluasi-header" className="ss-fade-up overflow-hidden">
          <HeroBand
            media={<Avatar name={session.scenario.client_name} src={avatarThumb(session.scenario.client_avatar_file, session.scenario.client_gender)} className="w-20 h-20 text-lg ring-4 ring-white shadow-sm" />}
            action={(
              <div data-noprint className="flex flex-col gap-2">
                {!isLecturer && (
                  <Button size="sm" icon="replay" data-tour="evaluasi-latih" className="min-h-8" onClick={() => navigate(briefing(classQuery))}>
                    Latih lagi
                  </Button>
                )}
                {ready && (
                  <Button variant="outline" size="sm" icon="download" data-tour="evaluasi-unduh" className="min-h-8" onClick={() => setChoosingPdf(true)}>
                    Unduh PDF
                  </Button>
                )}
              </div>
            )}
          >
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-xl md:text-2xl text-ink font-bold font-display break-words">{session.scenario.title}</h1>
                <StatusBadge status={session.status} evaluationStatus={evaluation?.status ?? 'none'} />
              </div>
              {isLecturer && reviews.data?.student && (
                <p className="text-[11px] text-slate-600">
                  Mahasiswa: <b>{reviews.data.student.name}</b> ({reviews.data.student.npm || 'tanpa NPM'}) · Kelas: <b>{reviews.data.student.class_name}</b>
                  {reviews.data.student.inactive && ' · Akun tidak aktif'}
                </p>
              )}
              {/* Nama mahasiswa ikut tercetak di PDF (dosen sudah punya baris sendiri di atas). */}
              {!isLecturer && user && (
                <p className="text-[11px] text-slate-600">
                  Mahasiswa: <b>{user.name}</b>{(user.npm || user.asal_institusi) && ` (${user.npm || user.asal_institusi})`}
                </p>
              )}
              {!isLecturer && (session.class_id || (exact && record?.parentNumber)) && (
                <p className="flex flex-wrap gap-x-3 text-[11px] text-slate-600">
                  {session.class_id && <span>Kelas: <b>{record?.class_name || 'Latihan kelas'}</b></span>}
                  {exact && record?.parentNumber && (
                    <Link to={`/evaluasi/${session.parent_session_id}`} className="font-semibold text-brand underline hover:no-underline">
                      Lanjutan dari Sesi {record.parentNumber}
                    </Link>
                  )}
                </p>
              )}
          </HeroBand>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-4">
            <section aria-label="Klien" data-tour="evaluasi-klien" className="flex flex-col gap-3 rounded-xl border border-slate-200 p-3.5">
              <h2 className="text-[10px] font-bold uppercase tracking-wide text-slate-600">Klien</h2>
              <dl className="grid grid-cols-[auto_1fr]">
                {[
                  ['Nama', session.scenario.client_name],
                  ['Usia', `${session.scenario.client_age} tahun`],
                  ['Pekerjaan', session.scenario.client_role],
                ].map(([term, value]) => (
                  <Fragment key={term}>
                    <dt className="border-t border-slate-200 py-1.5 pr-4 text-xs text-slate-600 first:border-t-0 first:pt-0">{term}</dt>
                    <dd className="border-t border-slate-200 py-1.5 text-xs font-bold text-ink break-words [&:nth-child(2)]:border-t-0 [&:nth-child(2)]:pt-0">{value}</dd>
                  </Fragment>
                ))}
              </dl>
              <div className="border-l-4 border-accent pl-3">
                <h3 className="text-[10px] font-bold uppercase tracking-wide text-slate-600">Target perubahan</h3>
                <p className="mt-1 text-xs leading-relaxed text-ink">{session.scenario.change_target?.trim() || 'Target perubahan belum ditetapkan'}</p>
              </div>
            </section>
            <section aria-label="Sesi" data-tour="evaluasi-sesi" className="flex flex-col gap-3 rounded-xl border border-slate-200 p-3.5">
              <AttemptSwitcher
                session={session}
                sessions={siblings}
                exact={exact}
                action={!isLecturer && !session.class_id && record && (
                  <button
                    type="button"
                    data-tour="evaluasi-hapus"
                    onClick={() => setDeleting(true)}
                    className="inline-flex h-7 items-center gap-1 rounded-full px-2.5 text-xs font-bold text-rose-700 transition hover:bg-rose-50 cursor-pointer"
                  >
                    <span className="material-symbols-outlined !text-[16px]" aria-hidden="true">delete</span>
                    Hapus
                  </button>
                )}
              />
              {/* flex-1 + auto-rows-fr: sel mengisi tinggi kartu yang disamakan dengan kotak Klien. */}
              <dl className="grid flex-1 grid-cols-2 auto-rows-fr gap-2">
                {facts.map(([term, value]) => (
                  <div key={term} className="flex flex-col justify-center rounded-lg border border-slate-200 px-3 py-2">
                    <dt className="text-xs text-slate-600">{term}</dt>
                    <dd className="text-xs font-bold text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            </section>
          </div>
        </Panel>
        {side && <div data-noprint className="flex flex-col [&>*]:flex-1">{side}</div>}
        </div>
      )}

      {session && (
        <>
          {session.class_id && reviews.error && (
            <ErrorState message={`Tinjauan dosen belum bisa dimuat. ${reviews.error.message}`} onRetry={reviews.reload} compact />
          )}

          {ready && (
            <p data-noprint className="flex items-start gap-1.5 text-[11px] leading-relaxed text-onpage-muted">
              <span className="material-symbols-outlined !text-[15px]" aria-hidden="true">info</span>
              <span><b>Umpan balik latihan.</b> Bukan nilai akhir, bukan penilaian kompetensi konseling, dan bukan diagnosis. Yang dinilai: seluruh sesi.</span>
            </p>
          )}
          {/* Penanda posisi asli bar tab (bar yang menempel tidak bisa dipakai sebagai patokan). */}
          <div ref={tabsStart} className="-mb-3 scroll-mt-[3.75rem]" />
          <div data-noprint data-tour="evaluasi-tabs" className="sticky top-[3.75rem] z-40">
            <Tabs
              items={tabs}
              value={tab}
              stretch
              className="bg-white rounded-full shadow-xs border border-slate-200"
              onChange={(id) => {
                setFocusTurn(null)
                setOrigin(null)
                goTo(id)
                // Berpindah tab dari tengah halaman: mulai dari awal isi tab yang baru.
                if (tabsStart.current.getBoundingClientRect().top < 60) tabsStart.current.scrollIntoView({ behavior: 'instant' })
              }}
            />
          </div>


          <div data-tour="evaluasi-konten" data-noprint={printing === 'short' || undefined} className="flex flex-col gap-3">
          {mounted('ringkasan') && (
            <div className={panel('ringkasan')}>
              {printHead('ringkasan')}
              {ready ? <SummaryTab session={session} evaluation={evaluation} isShort={isShort} /> : pendingPanel()}
            </div>
          )}
          {ready && mounted('miti') && (
            <div className={panel('miti')}>
              {printHead('miti')}
              <MitiTab evaluation={evaluation} turns={session.turns} isShort={isShort} />
            </div>
          )}
          {ready && mounted('proses') && (
            <div className={panel('proses')}>
              {printHead('proses')}
              <ProcessTab processes={evaluation.processes} turns={session.turns} isShort={isShort} />
            </div>
          )}
          {ready && mounted('vokal') && (
            <div className={panel('vokal')}>
              {printHead('vokal')}
              <VocalTab sessionId={session.id} turns={session.turns} labels={labels} onOpenTurn={openTurn} />
            </div>
          )}
          {(tab === 'transkrip' || full) && (
            <div className={`flex flex-col gap-3${full ? ' ss-print-page' : ''}`}>
              {printHead('transkrip')}
              {origin && !full && (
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
          </div>
        </>
      )}
    </div>
    {/* Tata letak cetak disusun di halaman yang sama; tirai ini menutupi area isi saja supaya perubahannya tidak terlihat. */}
    {printing && (
      <div
        data-noprint
        role="status"
        className="fixed top-14 bottom-0 right-0 z-[45] flex flex-col items-center justify-center gap-3 bg-surface text-onpage"
        style={{ left: document.querySelector('main')?.getBoundingClientRect().left ?? 0 }}
      >
        <Spinner size="lg" className="text-brand" />
        <p className="text-sm font-bold">Menyiapkan PDF…</p>
      </div>
    )}
    {deleting && (
      <DeleteSessionDialog
        record={record}
        siblings={siblings}
        exact={exact}
        onClose={() => setDeleting(false)}
        onDeleted={(parentId) => navigate(parentId ? `/evaluasi/${parentId}` : '/riwayat', { replace: true })}
      />
    )}
    {choosingPdf && <PdfDialog onClose={() => setChoosingPdf(false)} onChoose={(kind) => { setChoosingPdf(false); setPrinting(kind) }} />}
    </EvidenceProvider>
    </TurnLabels.Provider>
    </PrintContext.Provider>
  )
}
