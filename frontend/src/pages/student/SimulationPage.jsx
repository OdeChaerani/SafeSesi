import { useState, useEffect, useRef, useCallback } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import SimulationHeader from '../../components/simulation/SimulationHeader'
import VirtualClientStage from '../../components/simulation/VirtualClientStage'
import { ErrorState } from '../../components/ui/SectionState'
import Button from '../../components/ui/Button'
import { useRequest } from '../../hooks/useRequest'
import { useConfirm } from '../../hooks/useConfirm'
import { useToasts } from '../../hooks/useToasts'
import useClientVoice from '../../hooks/useClientVoice'
import { decodeBase64Audio } from '../../services/speech'
import { useSimulationApi } from '../../context/SimulationApiContext'
import Panel from '../../components/ui/Panel'
import FeatureGuide from '../../components/tour/FeatureGuide'
import IdleEndedModal from '../../components/simulation/IdleEndedModal'
import TopBar from '../../components/layout/TopBar'
import CloseButton from '../../components/ui/CloseButton'
import { SHORT_SESSION_S, LIMITED_SESSION_S } from '../../utils/evaluationShared'
import { formatClock } from '../../utils/format'
import { listSessions } from '../../services/sessions'
import { numberSessions } from '../../utils/sessionNumbers'
import { Bone, HeroSkeleton, SkeletonShell } from '../../components/ui/Skeleton'
// Isi konfirmasi mengakhiri sesi; dampak evaluasi mengikuti aturan durasi Rubrik 2.1 (lihat miti_evaluator.agents_to_run).
function endMessage({ seconds, hasTurns, suggested }) {
  let impact
  if (!hasTurns) impact = 'Belum ada percakapan yang tersimpan, jadi sesi ini tidak bisa dievaluasi.'
  else if (seconds <= SHORT_SESSION_S) {
    impact = 'Durasi belum lebih dari 5 menit, jadi evaluasi hanya memuat kode perilaku dan ukuran dari jumlah kode (%CR, R:Q, MIA, MINA). Skor global, proses MI, dan umpan balik tidak dinilai.'
  } else if (seconds < LIMITED_SESSION_S) {
    impact = 'Durasi sudah lebih dari 5 menit tetapi belum 10 menit. Evaluasi tetap lengkap, hanya saja skor global lebih sulit ditetapkan pada sesi pendek.'
  } else impact = 'Durasi sudah lebih dari 10 menit, jadi evaluasi akan memuat semua komponen.'
  return (
    <>
      <p>{suggested ? 'Percakapan sudah tampak menuju akhir. Sesi akan diakhiri sekarang.' : 'Percakapan belum tampak menuju akhir, jadi sesi ini akan ditutup lebih awal.'}</p>
      <p className="border-t border-slate-200 pt-3 text-[11px] leading-snug text-slate-600">{impact}</p>
    </>
  )
}

// Waktu kirim ditampilkan di samping awal bicara hanya bila jeda setelah selesai bicara terasa (data lama: tidak ada).
const SENT_GAP_MS = 3000
const sentLabel = (endMs, sentMs) =>
  sentMs != null && sentMs - (endMs || 0) >= SENT_GAP_MS ? formatClock(sentMs) : null

const toMessages = (session, counselorName) =>
  (session.turns || []).map((t) => ({
    sender: t.speaker,
    name: t.speaker === 'counselor' ? counselorName : session.scenario.client_name,
    time: formatClock(t.start_ms || 0),
    sentTime: t.speaker === 'counselor' && t.input_mode === 'voice' ? sentLabel(t.end_ms, t.sent_ms) : null,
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
// practice: ruang latihan pengantar (API skrip lewat SimulationApiContext), tanpa evaluasi dan panduan fitur biasa.
export function SimulationSession({ sessionId, user, practice = false }) {
  const navigate = useNavigate()
  const api = useSimulationApi()
  const load = useCallback(() => api.getSession(sessionId), [api, sessionId])
  const session = useRequest(load)
  const [endedHere, setEndedHere] = useState(false)
  const markEnded = useCallback(() => setEndedHere(true), []) // stabil: dipakai di dependensi efek ruang simulasi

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
          <SkeletonShell label="Memuat sesi"><HeroSkeleton /><Bone className="h-48 rounded-2xl" /></SkeletonShell>
        )}
      </Screen>
    )
  }

  if (practice && (endedHere || session.data.status === 'completed')) {
    return (
      <Screen>
        <Panel round="2xl" className="p-6 md:p-8 flex flex-col items-center text-center gap-3 max-w-md">
          <div className="w-12 h-12 rounded-full bg-brand-line text-brand flex items-center justify-center">
            <span className="material-symbols-outlined text-[28px]" aria-hidden="true">task_alt</span>
          </div>
          <h1 className="text-lg md:text-xl text-ink font-bold font-display">Latihan contoh selesai</h1>
          <p className="text-xs md:text-sm text-slate-500">Percakapan ini hanya untuk mencoba fitur. Tidak ada yang disimpan dan tidak ada evaluasi.</p>
          <Button className="mt-2" onClick={() => navigate('/beranda')}>Lanjutkan pengenalan</Button>
        </Panel>
      </Screen>
    )
  }

  if (endedHere || session.data.status === 'completed') {
    const isClass = Boolean(session.data.class_id)
    const idle = !endedHere && session.data.end_reason === 'idle'
    const hasTurns = (session.data.turns || []).length > 0
    return (
      <Screen>
        <Panel round="2xl" className="p-6 md:p-8 flex flex-col items-center text-center gap-3 max-w-md">
          <div className="w-12 h-12 rounded-full bg-brand-line text-brand flex items-center justify-center">
            <span className="material-symbols-outlined text-[28px]" aria-hidden="true">task_alt</span>
          </div>
          <h1 className="text-lg md:text-xl text-ink font-bold font-display">
            {endedHere ? 'Sesi telah diakhiri' : idle ? 'Sesi berakhir otomatis' : 'Sesi ini sudah selesai'}
          </h1>
          <p className="text-xs md:text-sm text-slate-500">
            {idle
              ? `Tidak ada aktivitas selama ${session.data.idle_limit_minutes} menit, jadi sesi ini ditutup. ${hasTurns ? 'Percakapan sampai giliran terakhir tetap tersimpan dan bisa dievaluasi.' : 'Belum ada percakapan, jadi tidak ada yang bisa dievaluasi.'}`
              : `Lihat evaluasi sesi ini atau kembali ke ${isClass ? 'beranda' : 'katalog latihan'}.`}
          </p>
          <div className="flex flex-wrap justify-center gap-2 mt-2">
            <Button variant="outline" onClick={() => navigate(isClass ? '/beranda' : '/latihan-mandiri')}>
              {isClass ? 'Kembali ke beranda' : 'Kembali ke katalog'}
            </Button>
            {(!idle || hasTurns) && (
              <Button icon="analytics" onClick={() => navigate(`/evaluasi/${sessionId}`, { replace: true })}>
                Lihat evaluasi
              </Button>
            )}
          </div>
        </Panel>
      </Screen>
    )
  }

  return <SimulationRoom session={session.data} user={user} onEnded={markEnded} practice={practice} />
}

function SimulationRoom({ session, user, onEnded, practice }) {
  const api = useSimulationApi()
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
    changeTarget: scenario.change_target,
  }
  const counselorName = user?.name || 'Konselor'

  // "Percobaan 2 · Sesi 3" dan nama kelas di header, dinomori seperti di briefing. Gagal dimuat: header tanpa keduanya.
  const loadPlace = useCallback(async () => {
    if (practice) return null
    const data = await listSessions({ limit: 100, scenarioId: scenario.id, type: session.class_id ? 'class' : 'independent' })
    return numberSessions(data.items.filter((item) => item.class_id === session.class_id)).find((item) => item.id === session.id)
  }, [practice, scenario.id, session.class_id, session.id])
  const place = useRequest(loadPlace).data

  const navigate = useNavigate()
  // Garis waktu sesi = jam dinding sejak sesi dibuat, menurut server. Jam perangkat tidak dipakai (performance.now
  // monoton) dan diselaraskan ulang dengan elapsed_ms server; tidak pernah di bawah akhir giliran terakhir di server.
  const [initial] = useState(() => ({
    origin: performance.now() - (session.elapsed_ms ?? 0),
    lastEnd: Math.max(0, ...(session.turns || []).map((t) => t.end_ms || 0)),
    activity: performance.now() - (session.idle_seconds ?? 0) * 1000, // saat aktivitas terakhir menurut server
  }))
  const originRef = useRef(initial.origin)
  const lastEndRef = useRef(initial.lastEnd)
  const activityRef = useRef(initial.activity)
  const warnedRef = useRef(false)
  const getElapsedMs = useCallback(() => Math.round(Math.max(performance.now() - originRef.current, lastEndRef.current)), []) // bulat: server menerima integer
  const syncClock = useCallback((elapsedMs, endMs) => {
    if (elapsedMs != null) originRef.current = performance.now() - elapsedMs
    if (endMs != null) lastEndRef.current = Math.max(lastEndRef.current, endMs)
  }, [])
  const lastSentRef = useRef(0)
  const [idleEnd, setIdleEnd] = useState(null) // { minutes, hasTurns }: sesi ditutup server karena tidak aktif

  const [messages, setMessages] = useState(() => toMessages(session, counselorName))
  const [isProcessing, setIsProcessing] = useState(false)
  const [isEnding, setIsEnding] = useState(false)
  const [elapsedSeconds, setElapsedSeconds] = useState(() => Math.floor(Math.max(session.elapsed_ms ?? 0, initial.lastEnd) / 1000))
  const [voiceError, setVoiceError] = useState(null)
  const [endHint, setEndHint] = useState(false) // saran mengakhiri sesi; muncul lagi tiap klien menandai akhir, kecuali sudah ditutup mahasiswa
  const endHintDismissedRef = useRef(false)
  const [endSuggested, setEndSuggested] = useState(false) // klien sudah menandai percakapan menuju akhir; tetap true walau saran ditutup
  // Ekspresi wajah avatar untuk ucapan yang sedang/terakhir disampaikan (label kasar dari backend, bukan Client State)
  const [clientExpression, setClientExpression] = useState('neutral')
  const voice = useClientVoice()
  const { addToast } = useToasts()
  const confirm = useConfirm()
  // Jejak di log backend bila suara klien tidak terdengar (tanpa isi percakapan).
  const reportVoice = (reason, turnNo = null) => api.reportVoiceFailure?.(sessionId, { reason, turn_no: turnNo, context_state: voice.contextState() })

  // Fungsi pembatal animasi teks klien yang sedang berjalan (efek ketik atau mengikuti suara)
  const typingTimerRef = useRef(null)
  const isOpenRef = useRef(true)

  // Aktivitas = giliran tersimpan di server (merekam atau mengetik belum dihitung), jadi peringatan menyuruh mengirim pesan.
  const markActivity = useCallback((idleSeconds = 0) => {
    activityRef.current = performance.now() - idleSeconds * 1000
    warnedRef.current = false
  }, [])

  useEffect(() => {
    if (idleEnd) return undefined // jam berhenti di akhir sesi
    const limitS = (session.idle_limit_minutes ?? 0) * 60
    const warnAtS = Math.max(limitS - 60, limitS / 2) // satu menit sebelum batas (atau separuhnya bila batas pendek)
    const timer = setInterval(() => {
      setElapsedSeconds(Math.floor(getElapsedMs() / 1000))
      const idleS = (performance.now() - activityRef.current) / 1000
      if (limitS && !isProcessing && !warnedRef.current && idleS >= warnAtS) {
        warnedRef.current = true
        addToast('warning', `Sesi akan berakhir otomatis sekitar ${Math.max(1, Math.round(limitS - idleS))} detik lagi bila tidak ada pesan yang terkirim.`)
      }
    }, 500)
    return () => clearInterval(timer)
  }, [idleEnd, getElapsedMs, isProcessing, session.idle_limit_minutes, addToast])

  // Keadaan sesi dari server: selaraskan jam, dan tangkap sesi yang sudah ditutup (tidak aktif, atau diakhiri di tab lain).
  const applyServerState = useCallback(
    (fresh) => {
      syncClock(fresh.elapsed_ms, Math.max(0, ...(fresh.turns || []).map((t) => t.end_ms || 0)))
      if (fresh.status !== 'completed') return markActivity(fresh.idle_seconds ?? 0)
      if (fresh.end_reason === 'idle') {
        setIdleEnd({ minutes: fresh.idle_limit_minutes, hasTurns: (fresh.turns || []).length > 0 })
        setElapsedSeconds(fresh.duration_seconds ?? 0)
      } else onEnded()
    },
    [syncClock, markActivity, onEnded],
  )

  // Kembali ke tab setelah laptop tidur atau tab di latar belakang: jam tidak boleh tertinggal.
  useEffect(() => {
    if (idleEnd) return undefined
    const onVisible = () => {
      if (document.visibilityState === 'visible') api.getSession(sessionId).then(applyServerState).catch(() => {})
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  }, [api, sessionId, idleEnd, applyServerState])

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
  const setClientText = (text, isTyping) =>
    setMessages((prev) => {
      const last = prev.length - 1
      if (last < 0 || prev[last].sender !== 'client') return prev
      const copy = [...prev]
      copy[last] = { ...copy[last], text, isTyping }
      return copy
    })
  const dropClientBubble = () =>
    setMessages((prev) => (prev.at(-1)?.sender === 'client' && prev.at(-1).isTyping ? prev.slice(0, -1) : prev))
  const newClientBubble = () => ({
    sender: 'client',
    name: clientInfo.name,
    time: formatClock(getElapsedMs()),
    text: '',
    isTyping: true,
  })
  // Giliran selesai ditampilkan: teks penuh, raut istirahat memakai segmen kalimat terakhir, dan saran mengakhiri sesi.
  const concludeClient = (fullText, lastExpression, suggestEnd) => {
    setClientExpression(lastExpression)
    setClientText(fullText, false)
    setIsProcessing(false)
    if (suggestEnd && !endHintDismissedRef.current) {
      setEndHint(true)
      setEndSuggested(true)
    }
  }

  // withVoice=false: tampilkan sebagai teks saja (suara balasan ini sudah gagal atau tidak diputar).
  const showClientResponse = (fullText, turnNo, expression, expressionSegments = [], suggestEnd = false, withVoice = true) => {
    typingTimerRef.current?.()
    typingTimerRef.current = null

    const segments = expressionSegments?.length
      ? expressionSegments
      : [{ start_char: 0, end_char: fullText.length, expression: expression || 'neutral' }]
    const firstExpression = segments[0]?.expression || expression || 'neutral'
    const lastExpression = segments.at(-1)?.expression || firstExpression

    setMessages((prev) => [...prev, newClientBubble()])
    const finish = () => {
      typingTimerRef.current = null
      concludeClient(fullText, lastExpression, suggestEnd)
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
    if (!withVoice || !api.getClientAudio) return present(typewriter) // ruang latihan pengantar: tanpa suara
    api.getClientAudio(sessionId, turnNo, firstExpression)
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
      .then((playing) => {
        if (!playing && isOpenRef.current) reportVoice('autoplay_blocked', turnNo)
        present(playing ? followVoice : typewriter)
      })
      .catch((err) => {
        setVoiceError(err.message)
        reportVoice('fetch_failed', turnNo)
        present(typewriter)
      })
  }

  // Giliran beraliran: gelembung klien (titik-titik "sedang menjawab") dibuat saat pesan dikirim, lalu terisi
  // kalimat demi kalimat mengikuti suara selagi Peran B masih menulis. Bila suara gagal, balasan akhir
  // ditampilkan sebagai teks (tanpa mengulang sintesis). Mengembalikan balasan akhir dari server.
  const streamTurn = async (body, sentMs) => {
    typingTimerRef.current?.()
    typingTimerRef.current = null
    setVoiceError(null)
    setMessages((prev) => [...prev, newClientBubble()])

    const voiceOn = voice.beginStream() // false: autoplay diblokir browser, balasan ini tanpa suara
    let voiceFailed = false
    let following = false
    let finalData = null
    let firstSentence = true

    const failVoice = (message, reason = null) => {
      if (voiceFailed) return
      voiceFailed = true
      if (reason) reportVoice(reason)
      following = false
      if (message) setVoiceError(message)
      voice.stop()
      typingTimerRef.current?.()
      typingTimerRef.current = null
    }
    // Teks mengikuti suara; selesai bila suara habis dan balasan akhir sudah diterima.
    const followVoice = () => {
      if (following) return
      following = true
      let raf
      let shown = -1
      const tick = () => {
        const spoken = voice.getCaption()
        if (spoken === null && finalData) {
          typingTimerRef.current = null
          const segments = finalData.expression_segments
          return concludeClient(finalData.content, segments?.at(-1)?.expression || finalData.expression || 'neutral', finalData.suggest_end)
        }
        if (spoken !== null && spoken.length !== shown) {
          shown = spoken.length
          setClientText(spoken, true)
        }
        raf = requestAnimationFrame(tick)
      }
      tick()
      typingTimerRef.current = () => cancelAnimationFrame(raf)
    }
    const onEvent = (event) => {
      if (event.type !== 'sentence' || !voiceOn || voiceFailed) return
      if (event.audio_error) return failVoice(event.audio_error, 'audio_error')
      if (firstSentence) {
        firstSentence = false
        setClientExpression(event.expression)
      }
      voice
        .pushChunk({
          audio: decodeBase64Audio(event.audio_base64),
          visemes: event.visemes || [],
          charEndMs: event.char_end_ms || [],
          text: event.text,
          expressionSegments: [{ start_char: 0, end_char: event.text.length, expression: event.expression }],
          fallbackExpression: event.expression,
        })
        .catch(() => failVoice('Suara klien tidak dapat diputar. Jawaban ditampilkan sebagai teks.', 'decode_failed'))
      followVoice()
    }

    let data
    try {
      data = await api.sendTurnStream(sessionId, body, onEvent)
    } catch (err) {
      failVoice(null)
      dropClientBubble()
      throw err
    }
    lastSentRef.current = sentMs
    syncClock(data.elapsed_ms, data.end_ms)
    markActivity()
    if (voiceFailed || data.voice_mismatch || !voiceOn || !following) {
      if (!voiceFailed) reportVoice(data.voice_mismatch ? 'voice_mismatch' : !voiceOn ? 'autoplay_blocked' : 'no_audio_event', data.turn_no)
      failVoice(null)
      dropClientBubble()
      showClientResponse(data.content, data.turn_no, data.expression || 'neutral', data.expression_segments, data.suggest_end, false)
      return data
    }
    finalData = data
    voice.endStream()
    return data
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
      time: formatClock(turn.start_ms),
      sentTime: timing ? sentLabel(turn.end_ms, sentMs) : null,
      text,
      isTyped: !timing,
    }

    setMessages((prev) => [...prev, counselorMsg])
    setIsProcessing(true)
    setEndHint(false) // percakapan berlanjut

    try {
      const body = { content: text, ...turn, sent_ms: sentMs }
      if (api.sendTurnStream) {
        await streamTurn(body, sentMs)
        return true
      }
      const data = await api.sendTurn(sessionId, body)
      lastSentRef.current = sentMs
      syncClock(data.elapsed_ms, data.end_ms)
      markActivity()
      showClientResponse(data.content, data.turn_no, data.expression || 'neutral', data.expression_segments, data.suggest_end)
      return true
    } catch (err) {
      // Balasan bisa hilang di jalan padahal giliran sudah tersimpan: cek server agar tidak terkirim dua kali.
      const fresh = await api.getSession(sessionId).catch(() => null)
      setIsProcessing(false)
      if (fresh?.turns?.some((t) => t.speaker === 'counselor' && t.start_ms === turn.start_ms && t.content === text)) {
        setMessages(toMessages(fresh, counselorName))
        reportVoice('recovered_without_voice', fresh.turns.at(-1)?.turn_no ?? null)
        return true
      }
      setMessages((prev) => prev.filter((m) => m !== counselorMsg))
      if (fresh?.status === 'completed') applyServerState(fresh)
      else addToast('error', `Pesan belum terkirim. ${err.message}`)
      return false
    }
  }

  const handleConfirmExit = async () => {
    const message = endMessage({
      seconds: Math.floor(getElapsedMs() / 1000),
      hasTurns: messages.some((m) => m.sender === 'counselor'),
      suggested: endSuggested,
    })
    if (!(await confirm({ title: endSuggested ? 'Akhiri sesi?' : 'Akhiri sesi lebih awal?', message, confirmLabel: 'Akhiri sesi', danger: true }))) return
    setIsEnding(true)
    try {
      await api.flushFaceObservations().catch(() => {}) // data wajah yang tertunda harus terkirim sebelum sesi ditutup
      await api.endSession(sessionId)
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
        category={practice ? 'Latihan Pengantar' : session.class_id ? place?.class_name || 'Latihan Kelas' : 'Latihan Mandiri'}
        sessionLabel={place && `Percobaan ${place.attempt} · Sesi ${place.number}`}
        elapsedSeconds={elapsedSeconds}
        onExitSession={handleConfirmExit}
        isEnding={isEnding}
        ended={Boolean(idleEnd)}
        endHint={endHint}
        onDismissEndHint={() => { endHintDismissedRef.current = true; setEndHint(false) }}
      />

      {/* 2. Workspace Area (tema terang) */}
      <div className="-mt-4 flex-1 flex flex-col md:flex-row relative w-full h-[calc(100vh-40px)] overflow-hidden bg-room">
        {/* Central Stage */}
        <VirtualClientStage
          client={clientInfo}
          onSendMessage={handleSendMessage}
          isProcessing={isProcessing || isEnding || Boolean(idleEnd)}
          isEnding={isEnding || Boolean(idleEnd)}
          messages={messages}
          sessionId={sessionId}
          getElapsedMs={getElapsedMs}
          voice={voice}
          expression={clientExpression}
          cameraLocked={Boolean(session.class_id)}
          practice={practice}
        />

        {user && !idleEnd && !practice && <FeatureGuide userId={user.id} userRole={user.role} params={{ menit: session.idle_limit_minutes }} />}

        {idleEnd && (
          <IdleEndedModal
            minutes={idleEnd.minutes}
            hasTurns={idleEnd.hasTurns}
            onEvaluation={() => navigate(`/evaluasi/${sessionId}`, { replace: true })}
            onContinue={() =>
              navigate(`/latihan-mandiri/${scenario.id}/briefing${session.class_id ? `?kelas=${session.class_id}` : ''}`, {
                state: { scenario: { mode: 'continue' } },
              })
            }
            onBack={() => navigate(session.class_id ? '/beranda' : '/latihan-mandiri')}
          />
        )}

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
