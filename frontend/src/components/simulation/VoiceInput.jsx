import { useEffect, useImperativeHandle, useRef, useState } from 'react'
import usePushToTalk from '../../hooks/usePushToTalk'
import { useToasts } from '../../hooks/useToasts'
import { useSimulationApi } from '../../context/SimulationApiContext'
import { withRetry } from '../../utils/retry'

// Tombol mikrofon: tekan untuk mulai, tekan lagi untuk selesai (hasil masuk kotak teks untuk ditinjau). Selama merekam
// induk menampilkan RecordingBar dan memanggil stopAndSend (langsung dikirim) atau cancel (dibuang) lewat ref.
// Induk memakai kotak teksnya untuk status dan hasil (onStatus, onReviewChange). Satu rekaman = satu giliran konselor.
// onSend(text, { start_ms, end_ms, words, vocal_token, transcript }) mengirim giliran; hasilnya false bila tidak tersimpan.
// large: tombol besar (mikrofon saja di tengah). sendOnStop: tekan mikrofon kedua kali langsung mengirim (tanpa kotak teks untuk meninjau).
export default function VoiceInput({ sessionId, getElapsedMs, onSend, onPress, onReviewChange, onStatus, disabled, sendOnStop = false, large = false, ref }) {
  const api = useSimulationApi()
  const { start, stop, cancel, level, isRecording } = usePushToTalk()
  const { addToast } = useToasts()
  const [phase, setPhase] = useState('idle') // idle | starting | recording | transcribing | review
  const [review, setReview] = useState(null)
  const [error, setError] = useState(null)
  const startedAtRef = useRef(0)
  const sendAfterRef = useRef(false)
  const [sending, setSending] = useState(false) // rekaman sedang diubah jadi teks lalu dikirim langsung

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
    if (phase === 'recording') {
      sendAfterRef.current = sendOnStop
      finish()
    } else if (phase === 'idle' || phase === 'review') begin()
  }

  const submit = async (sent) => {
    const { text, ...timing } = sent
    setReview(null)
    setPhase('idle')
    if (!(await onSend(text, timing))) {
      // Gagal terkirim: rekaman ditampilkan lagi agar bisa dikirim ulang tanpa merekam ulang.
      setReview(sent)
      setPhase('review')
    }
  }

  const finish = async () => {
    try {
      await finishInner()
    } finally {
      setSending(false)
    }
  }

  const finishInner = async () => {
    const sendNow = sendAfterRef.current
    sendAfterRef.current = false
    setSending(sendNow)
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
      // Unggahan rekaman panjang bisa putus di jaringan: ulang otomatis agar mahasiswa tidak perlu merekam ulang.
      const result = await withRetry(() => api.transcribeAudio(sessionId, recording.blob))
      const offset = startedAtRef.current
      const words = result.words.map((w) => ({ word: w.word, start_ms: offset + w.start_ms, end_ms: offset + w.end_ms }))
      const next = {
        text: result.text,
        transcript: result.text, // asli dari server; vocal_token terikat pada teks ini
        words,
        start_ms: words[0]?.start_ms ?? offset,
        end_ms: words.at(-1)?.end_ms ?? offset + Math.round(recording.durationMs),
        vocal_token: result.vocal_token, // hasil ukur suara dari server, dikirim bersama giliran
      }
      if (sendNow && next.text.trim()) return submit(next)
      setReview(next)
      setPhase('review')
    } catch (err) {
      setPhase('idle')
      setError(err.message)
    }
  }

  const send = async (editedText) => {
    if (review) await submit({ ...review, text: editedText ?? review.text })
  }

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

  useImperativeHandle(ref, () => ({
    send,
    dismiss,
    stopAndSend: () => {
      if (phase !== 'recording') return undefined
      sendAfterRef.current = true
      return finish()
    },
    cancel: () => {
      if (phase !== 'recording') return
      cancel()
      dismiss()
    },
    getLevel: level,
  }))

  const stopLabel = sendOnStop ? 'Selesai bicara dan kirim' : 'Selesai bicara, tinjau teks'
  const busy = phase === 'transcribing' || phase === 'starting'
  const spinning = busy || (large && sending) // tombol besar berputar juga saat giliran sedang dikirim
  // Kotak teks hanya untuk status dan transkrip; kesalahan muncul sebagai notifikasi, bukan di dalam kotak.
  const status = busy ? 'Mengubah suara menjadi teks…' : null
  useEffect(() => {
    if (error) addToast('error', error)
  }, [error, addToast])
  const showBar = isRecording || sending // tetap tampil selama rekaman dikirim langsung
  useEffect(() => {
    onStatus?.({ message: status, recording: showBar, listening: isRecording })
  }, [status, showBar, isRecording, onStatus])
  return (
    <div className="relative shrink-0">
      <span className="sr-only" role="status">{status}</span>
      <button
        type="button"
        onClick={toggle}
        disabled={disabled || busy}
        aria-label={isRecording ? stopLabel : 'Bicara'}
        className={`${large ? 'h-16 w-16 shadow-lg bg-accent text-brand border-accent hover:bg-accent-light' : 'h-11 w-11 bg-brand text-white border-brand hover:bg-brand-hover'} shrink-0 rounded-full flex items-center justify-center transition border select-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed`}
      >
        <span className={`material-symbols-outlined ${large ? '!text-[32px]' : 'text-xl'} ${spinning ? 'animate-spin' : ''}`} aria-hidden="true">
          {isRecording ? (large ? 'check' : 'stop') : spinning ? 'progress_activity' : 'mic'}
        </span>
      </button>
    </div>
  )
}
