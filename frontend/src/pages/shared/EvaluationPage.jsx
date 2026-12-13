import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { avatarThumb } from '../../components/simulation/avatarModels'
import Avatar from '../../components/ui/Avatar'
import BackLink from '../../components/ui/BackLink'
import Button from '../../components/ui/Button'
import { getEvaluation, requestEvaluation } from '../../services/evaluations'
import { getReviews } from '../../services/lecturer'
import { getSession, listSessions } from '../../services/sessions'
import { ErrorState } from '../../components/dashboard/SectionState'
import AttemptSwitcher from '../../components/history/AttemptSwitcher'
import { StatusBadge } from '../../components/history/SessionRow'
import { EvidenceProvider } from '../../components/evaluation/Evidence'
import Card, { EmptyNote } from '../../components/evaluation/Card'
import VocalTab from '../../components/evaluation/VocalTab'
import ReviewPanel, { StudentNotes } from '../../components/lecturer/ReviewPanel'
import { useRequest } from '../../hooks/useRequest'
import { useToasts } from '../../hooks/useToasts'
import { formatDateTime } from '../../utils/format'
import { numberSessions } from '../../utils/sessionNumbers'
import { buildTurnLabels } from '../../utils/turnLabels'
import Tabs from '../../components/ui/Tabs'
import { SHORT_SESSION_S, minutes, TurnLabels } from '../../components/evaluation/evaluationShared'
import { ReadyPanel, StatusPanel } from '../../components/evaluation/StatusPanels'
import { SummaryTab } from '../../components/evaluation/SummaryTab'
import { MitiTab } from '../../components/evaluation/MitiTab'
import { TranscriptTab } from '../../components/evaluation/TranscriptTab'
import { ProcessTab } from '../../components/evaluation/ProcessTab'
import HeroBand from '../../components/ui/HeroBand'
import Panel from '../../components/ui/Panel'

const POLL_MS = 3000

const TABS = [
  { id: 'ringkasan', label: 'Ringkasan', icon: 'dashboard' },
  { id: 'miti', label: 'Detail MITI', icon: 'bar_chart' },
  { id: 'proses', label: 'Proses MI', icon: 'route' },
  { id: 'vokal', label: 'Suara & wajah', icon: 'graphic_eq' },
  { id: 'transkrip', label: 'Transkrip', icon: 'forum' },
]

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
  const { addToast } = useToasts()
  const wasRunning = useRef(false)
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
            Transkrip tetap bisa ditinjau. Evaluasi dijalankan oleh mahasiswa.
          </EmptyNote>
        </Card>
      )
    }
    if (notFound) return <ReadyPanel seconds={session.duration_seconds} onRun={handleRun} busy={busy} />
    if (evaluation) return <StatusPanel evaluation={evaluation} onRun={handleRun} busy={busy} />
    return <p className="text-sm text-onpage-muted" role="status">Memuat hasil evaluasi...</p>
  }

  const facts = session
    ? [
        ['Waktu mulai', formatDateTime(session.started_at).split(', ').map((line) => <span key={line} className="block">{line}</span>)],
        ['Durasi', minutes(session.duration_seconds)],
        [isLecturer ? 'Giliran mahasiswa' : 'Giliran konselor', session.turns.filter((t) => t.speaker === 'counselor').length],
      ]
    : []

  const labels = buildTurnLabels(session?.turns)
  const panel = (id) => (tab === id ? 'flex flex-col gap-3' : 'hidden')
  // Tinjauan hanya ada pada sesi kelas; sesi mandiri tidak pernah punya catatan dosen.
  const side = session?.class_id && reviews.data && (isLecturer
    ? <ReviewPanel sessionId={session.id} reviews={reviews.data.reviews} average={reviews.data.score_average} gradedElsewhere={reviews.data.graded_elsewhere} onChanged={reviews.reload} />
    : <StudentNotes reviews={reviews.data.reviews} average={reviews.data.score_average} />)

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
      <div className="self-start -mb-2"><BackLink to={!isLecturer ? '/riwayat' : session?.class_id ? `/dosen/kelas/${session.class_id}/latihan/${session.scenario.id}` : '/dosen/kelas'} /></div>

      {!session && (detail.error ? (
        <ErrorState message={`Sesi tidak bisa dibuka. ${detail.error.message}`} onRetry={() => { detail.reload(); loadEvaluation() }} />
      ) : (
        <div role="status">
          <span className="sr-only">Memuat sesi</span>
          <span className="ss-skeleton block h-32 rounded-xl" />
        </div>
      ))}

      {session && (
        <div className={`grid grid-cols-1 gap-3 ${side ? 'lg:grid-cols-[minmax(0,7fr)_minmax(0,3fr)]' : ''}`}>
        <Panel as="header" round="2xl" data-tour="evaluasi-header" className="ss-fade-up overflow-hidden">
          <HeroBand
            media={<Avatar name={session.scenario.client_name} src={avatarThumb(session.scenario.client_avatar_file, session.scenario.client_gender)} className="w-20 h-20 text-lg ring-4 ring-white shadow-sm" />}
            action={!isLecturer && (
              <Button variant="outline" size="sm" icon="replay" className="min-h-9" onClick={() => navigate(briefing(classQuery))}>
                Latih skenario ini lagi
              </Button>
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
                    <dd className="font-semibold text-ink break-words">{value}</dd>
                  </Fragment>
                ))}
              </dl>
              <div className="bg-cream rounded-xl p-3">
                <h2 className="text-[10px] font-bold uppercase tracking-wide text-amber-800">Target perubahan</h2>
                <p className="mt-1 text-xs leading-relaxed text-ink">{session.scenario.change_target?.trim() || 'Target perubahan belum ditetapkan'}</p>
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
                    <dd className="text-sm font-bold text-ink">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          </div>
        </Panel>
        {side}
        </div>
      )}

      {session && (
        <>
          {session.class_id && reviews.error && (
            <ErrorState message={`Tinjauan dosen belum bisa dimuat. ${reviews.error.message}`} onRetry={reviews.reload} />
          )}

          {ready && (
            <p className="flex items-start gap-1.5 text-[11px] leading-relaxed text-onpage-muted">
              <span className="material-symbols-outlined !text-[15px]" aria-hidden="true">info</span>
              <span><b>Umpan balik latihan.</b> Bukan nilai akhir, bukan penilaian kompetensi konseling, dan bukan diagnosis. Yang dinilai: seluruh sesi.</span>
            </p>
          )}
          {/* Penanda posisi asli bar tab (bar yang menempel tidak bisa dipakai sebagai patokan). */}
          <div ref={tabsStart} className="-mb-3 scroll-mt-[3.75rem]" />
          <div data-tour="evaluasi-tabs" className="sticky top-[3.75rem] z-40">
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


          <div data-tour="evaluasi-konten" className="flex flex-col gap-3">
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
          </div>
        </>
      )}
    </div>
    </EvidenceProvider>
    </TurnLabels.Provider>
  )
}
