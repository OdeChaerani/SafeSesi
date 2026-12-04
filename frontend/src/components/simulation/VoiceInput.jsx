import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import usePushToTalk from '../../hooks/usePushToTalk'
import { transcribeAudio } from '../../services/speech'
import Button from '../ui/Button'
import CloseButton from '../ui/CloseButton'

const PREVIEW_MS = 3000 // ~20 permintaan/menit selama merekam: di bawah batas laju Groq

// Tombol bicara: tekan untuk mulai, tekan lagi untuk selesai, atau berhenti sendiri saat hening.
// Tanpa editable: panel di atas mikrofon menampilkan transkrip dengan tombol Rekam ulang dan Kirim.
// editable: tanpa panel; induk memakai kotak teksnya untuk status (onStatus) dan hasil (onReviewChange).
// Satu rekaman = satu giliran konselor.
// onSend(text, { start_ms, end_ms, words, vocal_token, transcript }) mengirim giliran; hasilnya false bila tidak tersimpan.
export default function VoiceInput({ sessionId, getElapsedMs, onSend, onPress, onReviewChange, onStatus, editable = false, disabled, ref }) {
  const finishRef = useRef(null)
  const { start, stop, snapshot, isRecording } = usePushToTalk({ onAutoStop: () => finishRef.current?.() })
  const [liveText, setLiveText] = useState('')
  const [phase, setPhase] = useState('idle') // idle | starting | recording | transcribing | review
  const [review, setReview] = useState(null)
  const [error, setError] = useState(null)
  const startedAtRef = useRef(0)

  const begin = async () => {
    onPress?.() // interaksi pengguna: kesempatan membuka kunci audio klien
    setError(null)
    setReview(null)
    setPhase('starting')
    startedAtRef.current = getElapsedMs()
    try {
      await start()
      setPhase('recording')
    } catch (err) {
      setPhase('idle')
      setError(err.message)
    }
  }

  const toggle = () => {
    if (disabled) return
    if (phase === 'recording') finish()
    else if (phase === 'idle' || phase === 'review') begin()
  }

  const finish = async () => {
    setPhase('transcribing')
    let recording
    try {
      recording = await stop()
    } catch (err) {
      setPhase('idle')
      setError(err.message)
      return
    }
    if (!recording) return
    try {
      const result = await transcribeAudio(sessionId, recording.blob)
      const offset = startedAtRef.current
      const words = result.words.map((w) => ({ word: w.word, start_ms: offset + w.start_ms, end_ms: offset + w.end_ms }))
      setReview({
        text: result.text,
        transcript: result.text, // asli dari server; vocal_token terikat pada teks ini
        words,
        start_ms: words[0]?.start_ms ?? offset,
        end_ms: words.at(-1)?.end_ms ?? offset + Math.round(recording.durationMs),
        vocal_token: result.vocal_token, // hasil ukur suara dari server, dikirim bersama giliran
      })
      setPhase('review')
    } catch (err) {
      setPhase('idle')
      setError(err.message)
    }
  }

  const send = async (editedText) => {
    if (!review) return
    const sent = { ...review, text: editedText ?? review.text }
    const { text, ...timing } = sent
    setReview(null)
    setPhase('idle')
    if (!(await onSend(text, timing))) {
      // Gagal terkirim: rekaman ditampilkan lagi agar bisa dikirim ulang tanpa merekam ulang.
      setReview(sent)
      setPhase('review')
    }
  }

  useEffect(() => {
    finishRef.current = finish
  })

  const reviewText = review?.text ?? null
  useEffect(() => {
    onReviewChange?.(reviewText)
  }, [reviewText, onReviewChange])

  // Transkrip yang ditinjau dibuang, tidak dikirim.
  const dismiss = () => {
    setReview(null)
    setError(null)
    setPhase('idle')
  }

  useImperativeHandle(ref, () => ({ send, dismiss }))

  // Teks sementara: rekaman sejauh ini dikirim ke Groq tiap PREVIEW_MS, satu permintaan dalam satu waktu.
  // shortcut: setiap kirim ditagih Groq minimal 10 detik audio; perbesar PREVIEW_MS bila kuota cepat habis.
  useEffect(() => {
    if (phase !== 'recording') return undefined
    let alive = true
    let inFlight = false
    const id = setInterval(async () => {
      const blob = !inFlight && snapshot()
      if (!blob) return
      inFlight = true
      try {
        const { text } = await transcribeAudio(sessionId, blob, { preview: true })
        if (alive) setLiveText(text)
      } catch {
        // Pratinjau boleh gagal (mis. belum ada ucapan); transkrip akhir tetap diambil saat selesai.
      } finally {
        inFlight = false
      }
    }, PREVIEW_MS)
    return () => {
      alive = false
      clearInterval(id)
      setLiveText('')
    }
  }, [phase, sessionId, snapshot])

  const busy = phase === 'transcribing' || phase === 'starting'
  const status = isRecording ? 'Mendengarkan… tekan mikrofon jika sudah selesai.' : busy ? 'Mengubah suara menjadi teks…' : error
  const live = isRecording ? liveText : ''
  useEffect(() => {
    onStatus?.(status ? { message: status, live } : null)
  }, [status, live, onStatus])
  return (
    <div className="relative shrink-0">
      {editable && <span className="sr-only" role="status">{status}</span>}
      {!editable && (review || status) && (
        /* Pembungkus luar untuk menengahkan: animasi masuk memakai transform. */
        <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-3 w-[min(22rem,calc(100vw-3rem))]">
        <div className="relative bg-white rounded-2xl shadow-lg border border-slate-200 p-3.5 text-ink ss-fade-up">
          {(review || (error && !busy && !isRecording)) && (
            <CloseButton size="sm" onClick={dismiss} className="absolute top-2 right-2" />
          )}
          {isRecording && (
            <p className="text-xs font-semibold flex items-center gap-2" role="status">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-pulse" /> Mendengarkan… tekan lagi jika sudah selesai, atau diam sejenak.
            </p>
          )}
          {isRecording && liveText && (
            <p className="mt-2 text-sm leading-relaxed text-slate-500 italic" aria-live="polite">{liveText}…</p>
          )}
          {busy && (
            <p className="text-xs font-semibold flex items-center gap-2" role="status">
              <span className="material-symbols-outlined animate-spin text-[16px]">progress_activity</span> Mengubah suara menjadi teks…
            </p>
          )}
          {error && (
            <p className="text-xs text-rose-700 flex gap-1.5 pr-7" role="alert">
              <span className="material-symbols-outlined text-[16px]">error</span>
              {error}
            </p>
          )}
          {review && (
            <div className="flex flex-col gap-2.5">
              <p className="text-sm leading-relaxed pr-7">“{review.text}”</p>
              <div className="flex gap-2 justify-end">
                <Button variant="outline" size="sm" icon="replay" onClick={begin}>Rekam ulang</Button>
                <Button size="sm" icon="send" onClick={() => send()} disabled={disabled}>Kirim</Button>
              </div>
            </div>
          )}
        </div>
        </div>
      )}
      <button
        type="button"
        onClick={toggle}
        disabled={disabled || busy}
        aria-pressed={isRecording}
        aria-label={isRecording ? 'Selesai bicara' : 'Bicara'}
        title={isRecording ? 'Selesai bicara' : 'Bicara'}
        className={`h-11 w-11 shrink-0 rounded-full flex items-center justify-center transition border select-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed ${
          isRecording
            ? 'bg-slate-400 text-white border-slate-400 scale-105 shadow-[0_0_0_4px_rgba(148,163,184,0.3)]'
            : 'bg-brand text-white border-brand hover:bg-brand-hover'
        }`}
      >
        <span className={`material-symbols-outlined text-xl ${busy ? 'animate-spin' : ''}`} aria-hidden="true">
          {isRecording ? 'stop' : busy ? 'progress_activity' : 'mic'}
        </span>
      </button>
    </div>
  )
}
