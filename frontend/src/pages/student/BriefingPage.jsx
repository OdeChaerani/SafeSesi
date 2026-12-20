import { useCallback, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import BriefingHeader from '../../components/briefing/BriefingHeader'
import ClientProfileCard from '../../components/briefing/ClientProfileCard'
import DeviceCheckModal from '../../components/briefing/DeviceCheckModal'
import PreviousSessionNotes from '../../components/briefing/PreviousSessionNotes'
import ResumeSessionCard from '../../components/briefing/ResumeSessionCard'
import SessionActionCard from '../../components/briefing/SessionActionCard'
import SessionSteps from '../../components/briefing/SessionSteps'
import { ErrorState } from '../../components/ui/SectionState'
import Button from '../../components/ui/Button'
import Collapse from '../../components/ui/Collapse'
import useBack from '../../hooks/useBack'
import { useRequest } from '../../hooks/useRequest'
import { useToasts } from '../../hooks/useToasts'
import { getClasses } from '../../services/classes'
import { getScenarioBriefing } from '../../services/scenarios'
import { createSession, listSessions } from '../../services/sessions'
import { numberSessions } from '../../utils/sessionNumbers'

const isId = (value) => /^[1-9]\d{0,17}$/.test(value)

function InvalidAddress({ message, onBack }) {
  return (
    <div role="alert" className="bg-white border border-slate-200 rounded-2xl p-8 flex flex-col items-center text-center gap-3">
      <span className="material-symbols-outlined text-[32px] text-rose-700" aria-hidden="true">error</span>
      <h1 className="text-base font-bold text-ink">Briefing tidak bisa dibuka</h1>
      <p className="text-sm text-slate-600 max-w-md">{message}</p>
      <Button icon="arrow_back" onClick={onBack} className="min-h-10">Kembali ke beranda</Button>
    </div>
  )
}

function Skeleton() {
  return (
    <div role="status" className="flex flex-col gap-4">
      <span className="sr-only">Memuat briefing</span>
      <span className="ss-skeleton block h-4 w-48 rounded" />
      <span className="ss-skeleton block h-7 w-80 max-w-full rounded" />
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
        <div className="lg:col-span-7 h-72 bg-white border border-slate-200 rounded-2xl p-6 space-y-4">
          <span className="ss-skeleton block h-14 w-2/3 rounded-xl" />
          <span className="ss-skeleton block h-20 rounded-xl" />
          <span className="ss-skeleton block h-16 rounded-xl" />
        </div>
        <div className="lg:col-span-5 h-72 bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
          <span className="ss-skeleton block h-14 rounded-xl" />
          <span className="ss-skeleton block h-14 rounded-xl" />
          <span className="ss-skeleton block h-11 rounded-xl" />
        </div>
      </div>
    </div>
  )
}

// resumeId: mode "buka lagi sesi ini" (?sesi=ID). Tidak ada sesi baru yang bisa dibuat dalam mode ini.
function Briefing({ scenarioId, classId, resumeId }) {
  const navigate = useNavigate()
  // Katalog masih mengirim pilihan awal lewat state navigasi; data skenario selalu dari server.
  const location = useLocation()
  const preset = location.state?.scenario
  const [chosenMode, setChosenMode] = useState(preset?.mode === 'continue' ? 'continue' : 'new')
  const [chosenParent, setChosenParent] = useState(preset?.parentSessionId ?? null)
  const [isStarting, setIsStarting] = useState(false)
  // Aksi yang menunggu cek perangkat: null, { type: 'start' }, atau { type: 'resume', sessionId }.
  const [pending, setPending] = useState(null)
  const startingRef = useRef(false)
  const { addToast } = useToasts()

  const loadBriefing = useCallback(async () => {
    try {
      const [scenario, classes] = await Promise.all([getScenarioBriefing(scenarioId, classId), classId ? getClasses() : []])
      const klass = classes.find((item) => item.id === classId)
      if (classId && !klass) throw Object.assign(new Error(), { status: 403 })
      return { scenario, className: klass?.name }
    } catch (err) {
      if (!classId || err.status !== 403) throw err
      throw new Error(
        'Akses tidak tersedia ke skenario ini lewat kelas tersebut, misalnya karena sudah tidak terdaftar di kelas atau skenarionya tidak lagi ditugaskan. Riwayat sesi tetap bisa dibuka.',
        { cause: err },
      )
    }
  }, [scenarioId, classId])
  const briefing = useRequest(loadBriefing)

  // Sesi milik sendiri pada konteks yang sama (mandiri, atau kelas ini), terbaru dulu. Semua status diambil
  // agar nomor sesi tidak bergeser saat sesi yang masih berjalan nanti selesai.
  const loadHistory = useCallback(async () => {
    // shortcut: API membatasi 100 baris; nomor sesi meleset bila satu skenario dicoba lebih dari itu.
    const data = await listSessions({ limit: 100, scenarioId, type: classId ? 'class' : 'independent' })
    return numberSessions(data.items.filter((item) => item.class_id === classId))
  }, [scenarioId, classId])
  const history = useRequest(loadHistory)

  const goBack = useBack(classId ? '/beranda' : '/latihan-mandiri')
  // Pilihan "Lanjutkan" disimpan di riwayat browser agar tetap sama saat kembali dari evaluasi.
  const openFeedback = (id) => {
    navigate(`${location.pathname}${location.search}`, { replace: true, state: { scenario: { mode: 'continue', parentSessionId: id } } })
    navigate(`/evaluasi/${id}`)
  }

  if (briefing.data === undefined) {
    if (!briefing.error) return <Skeleton />
    return (
      <ErrorState message={`Briefing tidak bisa dibuka. ${briefing.error.message}`} onRetry={briefing.reload}>
        <Button variant="outline" size="sm" icon="arrow_back" onClick={() => navigate('/beranda')} className="min-h-10">
          Kembali ke beranda
        </Button>
        <Button variant="outline" size="sm" icon="history" onClick={() => navigate('/riwayat')} className="min-h-10">
          Buka riwayat
        </Button>
      </ErrorState>
    )
  }

  const { scenario, className } = briefing.data
  // Aturan dosen (latihan kelas saja). Batas percobaan habis: percobaan baru ditutup, sesi lanjutan tetap boleh
  // selama jumlah sesi percobaan itu belum mencapai yang ditetapkan dosen.
  const rules = classId && scenario.max_attempts != null
    ? { used: scenario.attempts_used, max: scenario.max_attempts, sessions: scenario.required_sessions }
    : null
  // Hanya sesi terakhir tiap percobaan yang bisa dilanjutkan, dan hanya bila jumlah sesinya belum penuh (ditegakkan juga di backend).
  const continuable =
    history.data?.filter(
      (item) => item.status === 'completed' && item.has_turns !== false && !item.hasNext && (rules === null || item.number < rules.sessions),
    ) ?? []
  const exhausted = rules !== null && rules.used >= rules.max
  const wantContinue = chosenMode === 'continue' || exhausted
  const mode = !resumeId && wantContinue && continuable.length > 0 ? 'continue' : 'new'
  const startBlocked = exhausted && mode === 'new'
  const resumable = history.data?.find((item) => item.id === resumeId && item.status === 'in_progress')
  const picked = continuable.find((item) => item.id === chosenParent) ?? continuable[0]
  const parent = mode === 'continue' ? picked : undefined
  const parentId = parent?.id ?? null
  // Nomor sesi yang akan dibuat, agar tidak terbaca seolah sesi terpilih belum dijalani.
  const startLabel = parent ? `Mulai sesi ${parent.number + 1}` : 'Mulai sesi'
  // Pilihan "lanjutkan" dari katalog belum bisa dipastikan selama riwayat dimuat.
  const isWaitingHistory = chosenMode === 'continue' && history.data === undefined && !history.error

  const openSimulation = (sessionId) => navigate(`/simulasi/${sessionId}`)

  const start = async () => {
    if (startingRef.current || isWaitingHistory || startBlocked) return
    startingRef.current = true
    setIsStarting(true)
    try {
      const created = await createSession({
        scenario_id: scenarioId,
        class_id: classId,
        // "repeat" = mulai dari awal untuk skenario yang sudah pernah dicoba.
        mode: mode === 'continue' ? 'continue' : scenario.total_attempts > 0 ? 'repeat' : 'new',
        parent_session_id: parentId,
      })
      openSimulation(created.id)
    } catch (err) {
      addToast('error', `Sesi gagal dibuat. ${err.message}`)
      if (err.status === 409) history.reload() // sudah dilanjutkan, mis. dari tab lain
      startingRef.current = false
      setIsStarting(false)
      setPending(null) // tutup modal agar pesan galat terlihat
    }
  }

  const askStart = () => setPending({ type: 'start' })
  const askResume = (sessionId) => setPending({ type: 'resume', sessionId })
  const confirm = () => (pending.type === 'resume' ? openSimulation(pending.sessionId) : start())

  return (
    <div className="flex flex-col gap-3 w-full pb-4">
      <BriefingHeader title={scenario.title} className={className} onBack={goBack} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
        <div className="lg:col-span-8 flex flex-col">
          <div data-tour="briefing-profil">
            <ClientProfileCard scenario={scenario} />
          </div>
          <Collapse open={mode === 'continue'}>
            <div className="pt-3">
              {parentId && (
                <PreviousSessionNotes
                  sessionId={parentId}
                  sessionLabel={`Percobaan ${parent.attempt} · Sesi ${parent.number}`}
                  onOpenFeedback={openFeedback}
                />
              )}
            </div>
          </Collapse>
          <div data-tour="briefing-alur" className="mt-3">
            <SessionSteps />
          </div>
        </div>

        <div className="lg:col-span-4">
          {/* Mode baru: kartu setinggi kolom kiri. Mode lanjutkan: kolom kiri bisa panjang, jadi kartu tetap menempel agar tombol mulai terjangkau. */}
          <div data-tour="briefing-aksi" className={`flex flex-col gap-4 lg:sticky lg:top-[4.5rem] ${mode === 'continue' ? '' : 'lg:min-h-full'}`}>
            {resumeId ? (
              <ResumeSessionCard
                history={history}
                session={resumable}
                isClass={Boolean(classId)}
                idleMinutes={scenario.idle_limit_minutes}
                onResume={() => askResume(resumeId)}
                onOpenHistory={() => navigate('/riwayat')}
              />
            ) : (
            <SessionActionCard
              className={className}
              history={history}
              continuable={continuable}
              mode={mode}
              startLabel={startLabel}
              onModeChange={setChosenMode}
              parentId={parentId}
              onParentChange={setChosenParent}
              activeSessionId={scenario.active_session_id}
              onResume={askResume}
              onStart={askStart}
              isStarting={isStarting || isWaitingHistory}
              rules={rules}
              startBlocked={startBlocked}
              idleMinutes={scenario.idle_limit_minutes}
              onOpenFeedback={openFeedback}
            />
            )}
          </div>
        </div>
      </div>

      {/* Layar sempit: tombol mulai menempel di bawah agar selalu terjangkau. */}
      {(!resumeId || resumable) && (
        <div data-tour="briefing-mulai" className="lg:hidden sticky bottom-3 z-20">
          <Button
            iconRight="play_arrow"
            loading={isStarting || isWaitingHistory}
            disabled={startBlocked && !resumeId}
            onClick={resumeId ? () => askResume(resumeId) : askStart}
            className="w-full min-h-12 !shadow-lg"
          >
            {resumeId ? 'Buka lagi sesi' : isStarting ? 'Menyiapkan sesi...' : parent ? `Lanjutkan ke sesi ${parent.number + 1}` : startLabel}
          </Button>
        </div>
      )}

      {pending && (
        <DeviceCheckModal
          isClass={Boolean(classId)}
          confirmLabel={pending.type === 'resume' ? 'Buka lagi sesi' : startLabel}
          isStarting={isStarting}
          onConfirm={confirm}
          onClose={() => setPending(null)}
        />
      )}
    </div>
  )
}

export default function BriefingPage() {
  const { scenarioId } = useParams()
  const [searchParams] = useSearchParams()
  const classParam = searchParams.get('kelas')
  const resumeParam = searchParams.get('sesi')
  const navigate = useNavigate()

  if (!isId(scenarioId) || [classParam, resumeParam].some((value) => value !== null && !isId(value))) {
    return <InvalidAddress message="Alamat skenario, kelas, atau sesi tidak valid." onBack={() => navigate('/beranda')} />
  }
  const classId = classParam === null ? null : Number(classParam)
  const resumeId = resumeParam === null ? null : Number(resumeParam)
  // key: pindah skenario, kelas, atau sesi memulai halaman dengan keadaan bersih.
  return (
    <Briefing
      key={`${scenarioId}-${classId}-${resumeId}`}
      scenarioId={Number(scenarioId)}
      classId={classId}
      resumeId={resumeId}
    />
  )
}
