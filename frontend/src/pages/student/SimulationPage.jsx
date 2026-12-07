import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import SimulationHeader from '../../components/simulation/SimulationHeader'
import VirtualClientStage from '../../components/simulation/VirtualClientStage'
import { ErrorState } from '../../components/dashboard/SectionState'
import Button from '../../components/ui/Button'
import { useRequest } from '../../hooks/useRequest'
import { useConfirm } from '../../hooks/useConfirm'
import { useToasts } from '../../hooks/useToasts'
import useClientVoice from '../../hooks/useClientVoice'
import { flushFaceObservations } from '../../hooks/useFaceObservation'
import { endSession, getSession, sendTurn } from '../../services/sessions'
import { getClientAudio } from '../../services/speech'
import Panel from '../../components/ui/Panel'
import TopBar from '../../components/layout/TopBar'
import CloseButton from '../../components/ui/CloseButton'

const formatTimestamp = (totalSecs) => {
  const mins = String(Math.floor(totalSecs / 60)).padStart(2, '0')
  const secs = String(totalSecs % 60).padStart(2, '0')
  return `${mins}:${secs}`
}

const toMessages = (session, counselorName) =>
  (session.turns || []).map((t) => ({
    sender: t.speaker,
    name: t.speaker === 'counselor' ? counselorName : session.scenario.client_name,
    time: formatTimestamp(Math.floor((t.start_ms || 0) / 1000)),
    text: t.content,
    isTyping: false,
    isTyped: t.input_mode === 'text',
  }))

// Layar di luar ruang simulasi (memuat, gagal, selesai): bingkai dan latarnya sama dengan halaman mahasiswa lain.
const Screen = ({ children }) => (
  <div className="ss-app ss-light w-full min-h-screen flex flex-col text-ink">
    <TopBar />
    <div className="flex-1 flex flex-col items-center justify-center gap-3 p-4">{children}</div>
  </div>
)

export default function SimulationPage({ user }) {
  const { sessionId } = useParams()
  // key: pindah sesi memulai halaman dari nol, tanpa sisa data sesi sebelumnya.
  return <SimulationSession key={sessionId} sessionId={sessionId} user={user} />
}

// Memuat sesi, lalu memilih layar: memuat, gagal, sudah selesai, atau ruang simulasi.
function SimulationSession({ sessionId, user }) {
  const navigate = useNavigate()
  const load = useCallback(() => getSession(sessionId), [sessionId])
  const session = useRequest(load)
  const [endedHere, setEndedHere] = useState(false)

  if (session.data === undefined) {
    return (
      <Screen>
        {session.error ? (
          <>
            <ErrorState message={`Sesi tidak bisa dibuka. ${session.error.message}`} onRetry={session.reload} />
            <Button variant="outline" icon="arrow_back" onClick={() => navigate('/beranda')} className="min-h-10">
              Kembali ke beranda
            </Button>
          </>
        ) : (
          <p role="status" className="flex items-center gap-2 text-sm font-semibold text-brand">
            <span className="ss-spinner" aria-hidden="true" /> Memuat sesi…
          </p>
        )}
      </Screen>
    )
  }

  if (endedHere || session.data.status === 'completed') {
    const isClass = Boolean(session.data.class_id)
    return (
      <Screen>
        <Panel round="2xl" className="p-6 md:p-8 flex flex-col items-center text-center gap-3 max-w-md">
          <div className="w-12 h-12 rounded-full bg-brand-line text-brand flex items-center justify-center">
            <span className="material-symbols-outlined text-[28px]" aria-hidden="true">task_alt</span>
          </div>
          <h1 className="text-lg md:text-xl text-ink font-bold font-display">
            {endedHere ? 'Sesi telah diakhiri' : 'Sesi ini sudah selesai'}
          </h1>
          <p className="text-xs md:text-sm text-slate-500">
            Lihat evaluasi sesi ini atau kembali ke {isClass ? 'beranda' : 'katalog latihan'}.
          </p>
          <div className="flex flex-wrap justify-center gap-2 mt-2">
            <Button variant="outline" onClick={() => navigate(isClass ? '/beranda' : '/latihan-mandiri')}>
              {isClass ? 'Kembali ke beranda' : 'Kembali ke katalog'}
            </Button>
            <Button icon="analytics" onClick={() => navigate(`/evaluasi/${sessionId}`, { replace: true })}>
              Lihat evaluasi
            </Button>
          </div>
        </Panel>
      </Screen>
    )
  }

  return <SimulationRoom session={session.data} user={user} onEnded={() => setEndedHere(true)} />
}

function SimulationRoom({ session, user, onEnded }) {
  const sessionId = session.id
  const { scenario } = session
  // Backend hanya mengirim ringkasan publik skenario (tanpa persona/kasus/hidden facts).
  const clientInfo = {
    name: scenario.client_name,
    age: scenario.client_age,
    gender: scenario.client_gender,
    avatarFile: scenario.client_avatar_file,
    role: scenario.client_role,
    problem: scenario.initial_summary,
  }
  const counselorName = user?.name || 'Konselor'

  // Garis waktu sesi (ms sejak simulasi dimulai) melanjutkan dari akhir giliran terakhir di server,
  // sehingga waktu saat mahasiswa pergi tidak terhitung.
  const [timelineStart] = useState(() => Math.max(0, ...(session.turns || []).map((t) => t.end_ms || 0)))
  const [origin] = useState(() => Date.now() - timelineStart)
  const getElapsedMs = () => Date.now() - origin
  const lastSentRef = useRef(0)

  const [messages, setMessages] = useState(() => toMessages(session, counselorName))
  const [isProcessing, setIsProcessing] = useState(false)
  const [isEnding, setIsEnding] = useState(false)
  const [elapsedSeconds, setElapsedSeconds] = useState(() => Math.floor(timelineStart / 1000))
  const [voiceError, setVoiceError] = useState(null)
  // Ekspresi wajah avatar untuk ucapan yang sedang/terakhir disampaikan (label kasar dari backend, bukan Client State)
  const [clientExpression, setClientExpression] = useState('neutral')
  const voice = useClientVoice()
  const { addToast } = useToasts()
  const confirm = useConfirm()

  // Fungsi pembatal animasi teks klien yang sedang berjalan (efek ketik atau mengikuti suara)
  const typingTimerRef = useRef(null)
  const isOpenRef = useRef(true)

  useEffect(() => {
    const timer = setInterval(() => setElapsedSeconds(Math.floor((Date.now() - origin) / 1000)), 500)
    return () => clearInterval(timer)
  }, [origin])

  // Saat ruang ditutup: hentikan efek ketik dan jangan memutar suara yang baru tiba.
  useEffect(() => {
    isOpenRef.current = true
    return () => {
      isOpenRef.current = false
      typingTimerRef.current?.()
    }
  }, [])

  // Menampilkan jawaban klien di transkrip. Bila suara klien diputar, teks & ekspresi mengikuti waktunya
  // (char_end_ms dari ElevenLabs); bila suara gagal atau menunggu izin autoplay, memakai efek ketik.
  const showClientResponse = (fullText, turnNo, expression, expressionSegments = []) => {
    typingTimerRef.current?.()
    typingTimerRef.current = null

    const segments = expressionSegments?.length
      ? expressionSegments
      : [{ start_char: 0, end_char: fullText.length, expression: expression || 'neutral' }]
    const firstExpression = segments[0]?.expression || expression || 'neutral'
    const lastExpression = segments.at(-1)?.expression || firstExpression

    setMessages((prev) => [
      ...prev,
      {
        sender: 'client',
        name: clientInfo.name,
        time: formatTimestamp(Math.floor(getElapsedMs() / 1000)),
        text: '',
        isTyping: true,
      },
    ])
    const setClientText = (text, isTyping) =>
      setMessages((prev) => {
        const last = prev.length - 1
        if (last < 0 || prev[last].sender !== 'client') return prev
        const copy = [...prev]
        copy[last] = { ...copy[last], text, isTyping }
        return copy
      })
    const finish = () => {
      typingTimerRef.current = null
      setClientExpression(lastExpression) // raut istirahat memakai segmen kalimat terakhir
      setClientText(fullText, false)
      setIsProcessing(false)
    }

    const typewriter = () => {
      let charIndex = 0
      // Kecepatan adaptif: teks panjang diketik lebih cepat agar pengguna tidak menunggu lama
      const charDelay = fullText.length > 200 ? 14 : fullText.length > 100 ? 18 : 22
      const id = setInterval(() => {
        charIndex += 1
        if (charIndex < fullText.length) setClientText(fullText.slice(0, charIndex), true)
        else {
          clearInterval(id)
          finish()
        }
      }, charDelay)
      typingTimerRef.current = () => clearInterval(id)
    }

    const followVoice = () => {
      let raf
      let shown = -1
      const tick = () => {
        const spoken = voice.getCaption()
        if (spoken === null) return finish() // suara selesai atau dihentikan
        if (spoken.length !== shown) {
          shown = spoken.length
          setClientText(spoken, true)
        }
        raf = requestAnimationFrame(tick)
      }
      tick()
      typingTimerRef.current = () => cancelAnimationFrame(raf)
    }

    // Raut awal dipasang bersamaan dengan suara (atau teks, bila suara tidak diputar), bukan saat balasan tiba.
    const present = (show) => {
      setClientExpression(firstExpression)
      show()
    }

    setVoiceError(null)
    getClientAudio(sessionId, turnNo)
      .then(
        (speech) =>
          isOpenRef.current &&
          voice.speak({
            ...speech,
            text: fullText,
            expressionSegments: segments,
            fallbackExpression: firstExpression,
          }),
      )
      .then((playing) => present(playing ? followVoice : typewriter))
      .catch((err) => {
        setVoiceError(err.message)
        present(typewriter)
      })
  }

  // timing (input suara): { start_ms, end_ms, words } dari STT. Ketikan tidak punya durasi bicara:
  // awal dan akhirnya sama dengan saat dikirim, tanpa words.
  // Mengembalikan false bila pesan tidak tersimpan, agar masukan dikembalikan ke mahasiswa.
  const handleSendMessage = async (text, timing = null) => {
    if (timing && timing.start_ms < lastSentRef.current) {
      setVoiceError('Rekaman ini dibuat sebelum giliran terakhir. Rekam ulang.')
      return false
    }
    const sentMs = getElapsedMs()
    const turn = timing || { start_ms: sentMs, end_ms: sentMs }
    const counselorMsg = {
      sender: 'counselor',
      name: counselorName,
      time: formatTimestamp(Math.floor(turn.start_ms / 1000)),
      text,
      isTyped: !timing,
    }

    setMessages((prev) => [...prev, counselorMsg])
    setIsProcessing(true)

    try {
      const data = await sendTurn(sessionId, { content: text, ...turn, sent_ms: sentMs })
      lastSentRef.current = sentMs
      showClientResponse(data.content, data.turn_no, data.expression || 'neutral', data.expression_segments)
      return true
    } catch (err) {
      // Balasan bisa hilang di jalan padahal giliran sudah tersimpan: cek server agar tidak terkirim dua kali.
      const fresh = await getSession(sessionId).catch(() => null)
      setIsProcessing(false)
      if (fresh?.turns?.some((t) => t.speaker === 'counselor' && t.start_ms === turn.start_ms && t.content === text)) {
        setMessages(toMessages(fresh, counselorName))
        return true
      }
      setMessages((prev) => prev.filter((m) => m !== counselorMsg))
      if (fresh?.status === 'completed') onEnded()
      else addToast('error', `Pesan belum terkirim. ${err.message}`)
      return false
    }
  }

  const handleConfirmExit = async () => {
    if (!(await confirm({ title: 'Akhiri sesi?', message: 'Sesi latihan ini akan diakhiri sekarang.', confirmLabel: 'Akhiri sesi', danger: true }))) return
    setIsEnding(true)
    try {
      await flushFaceObservations().catch(() => {}) // data wajah yang tertunda harus terkirim sebelum sesi ditutup
      await endSession(sessionId, getElapsedMs())
    } catch (err) {
      setIsEnding(false)
      addToast('error', `Sesi belum diakhiri. ${err.message}`)
      return
    }
    voice.stop()
    onEnded()
  }

  return (
    <div className="ss-app w-full h-screen flex flex-col bg-room text-ink overflow-hidden">
      {/* 1. Header Bar: Navbar Putih dengan Timer di samping tombol Akhiri Sesi */}
      <SimulationHeader
        scenarioTitle={scenario.title}
        category={session.class_id ? 'Latihan Kelas' : 'Latihan Mandiri'}
        elapsedSeconds={elapsedSeconds}
        onExitSession={handleConfirmExit}
        isEnding={isEnding}
      />

      {/* 2. Workspace Area (tema terang) */}
      <div className="-mt-4 flex-1 flex flex-col md:flex-row relative w-full h-[calc(100vh-40px)] overflow-hidden bg-room">
        {/* Central Stage */}
        <VirtualClientStage
          client={clientInfo}
          onSendMessage={handleSendMessage}
          isProcessing={isProcessing || isEnding}
          messages={messages}
          sessionId={sessionId}
          getElapsedMs={getElapsedMs}
          voice={voice}
          expression={clientExpression}
        />

        {voiceError && (
          <div className="absolute top-16 left-1/2 -translate-x-1/2 z-40 flex items-center gap-2 bg-white text-ink text-xs px-3 py-2 rounded-xl shadow-xl border border-amber-200" role="alert">
            <span className="material-symbols-outlined text-[16px] text-amber-600">volume_off</span>
            <span>{voiceError}</span>
            <CloseButton size="sm" onClick={() => setVoiceError(null)} />
          </div>
        )}
      </div>

    </div>
  )
}
