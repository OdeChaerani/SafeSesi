import { useCallback, useEffect, useRef, useState } from 'react'
import { buildExpressionCues, expressionAtTime } from '../utils/expressionCues'

// Memutar suara klien lewat Web Audio; avatar membaca viseme yang aktif (atau volume, bila cue tidak ada) untuk lip-sync.
// Browser hanya mengizinkan audio setelah interaksi pengguna: panggil unlock() di dalam handler klik/tekan.
export default function useClientVoice() {
  const ctxRef = useRef(null)
  const analyserRef = useRef(null)
  const sourceRef = useRef(null)
  const dataRef = useRef(null)
  const pendingRef = useRef(null)
  const playingRef = useRef(null) // { visemes, charEndMs, text, prefix, durationMs, startedAt (detik AudioContext) }
  const playNextRef = useRef(null)
  const streamRef = useRef(null) // aliran kalimat: { chunks (siap diputar), decoding (rantai Promise), spoken (teks yang sudah selesai terucap), open }
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [needsUnlock, setNeedsUnlock] = useState(false)

  const context = useCallback(() => {
    if (!ctxRef.current) {
      const ctx = new (window.AudioContext || window.webkitAudioContext)()
      const analyser = ctx.createAnalyser()
      analyser.fftSize = 1024
      analyser.connect(ctx.destination)
      ctxRef.current = ctx
      analyserRef.current = analyser
      dataRef.current = new Float32Array(analyser.fftSize)
    }
    return ctxRef.current
  }, [])

  const playBuffer = useCallback(async ({
    audio,
    visemes = [],
    charEndMs = [],
    text = '',
    expressionSegments = [],
    fallbackExpression = 'neutral',
  }) => {
    const ctx = context()
    const buffer = await ctx.decodeAudioData(audio)
    sourceRef.current?.stop()
    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(analyserRef.current)
    source.onended = () => {
      if (sourceRef.current === source) {
        sourceRef.current = null
        playingRef.current = null
        setIsSpeaking(false)
      }
    }
    const durationMs = buffer.duration * 1000
    const expressionCues = buildExpressionCues(expressionSegments, charEndMs, durationMs, fallbackExpression)
    sourceRef.current = source
    playingRef.current = { visemes, charEndMs, text, expressionCues, durationMs, startedAt: ctx.currentTime }
    setIsSpeaking(true)
    source.start()
  }, [context])

  const unlock = useCallback(async () => {
    const ctx = context()
    if (ctx.state !== 'running') await ctx.resume()
    if (pendingRef.current) {
      const pending = pendingRef.current
      pendingRef.current = null
      setNeedsUnlock(false)
      await playBuffer(pending)
    }
  }, [context, playBuffer])

  // speech = { audio: ArrayBuffer, visemes: [{viseme, start_ms, end_ms}], charEndMs?: [ms per huruf], text?: string }
  // Hasil: true bila suara langsung diputar, false bila menunggu ketukan (autoplay diblokir browser).
  const speak = useCallback(async (speech) => {
    if (context().state !== 'running') {
      pendingRef.current = speech
      setNeedsUnlock(true)
      return false
    }
    await playBuffer(speech)
    return true
  }, [context, playBuffer])

  // Status AudioContext untuk laporan kegagalan suara ('none' = belum dibuat).
  const contextState = useCallback(() => ctxRef.current?.state ?? 'none', [])

  const stop = useCallback(() => {
    streamRef.current = null
    sourceRef.current?.stop()
    sourceRef.current = null
    playingRef.current = null
    setIsSpeaking(false)
  }, [])

  // Memutar potongan berikutnya dari aliran; dipanggil saat potongan baru siap atau potongan sebelumnya selesai.
  const playNext = useCallback(() => {
    const stream = streamRef.current
    if (!stream || sourceRef.current) return
    const chunk = stream.chunks.shift()
    if (!chunk) return
    const ctx = context()
    const source = ctx.createBufferSource()
    source.buffer = chunk.buffer
    source.connect(analyserRef.current)
    const prefix = stream.spoken ? `${stream.spoken} ` : ''
    source.onended = () => {
      if (sourceRef.current !== source) return
      sourceRef.current = null
      playingRef.current = null
      stream.spoken = prefix + chunk.text
      if (stream.chunks.length) return playNextRef.current()
      setIsSpeaking(false)
      if (!stream.open && streamRef.current === stream) streamRef.current = null // aliran selesai dan habis diputar
    }
    const durationMs = chunk.buffer.duration * 1000
    const expressionCues = buildExpressionCues(chunk.expressionSegments, chunk.charEndMs, durationMs, chunk.fallbackExpression)
    sourceRef.current = source
    playingRef.current = { visemes: chunk.visemes, charEndMs: chunk.charEndMs, text: chunk.text, prefix, expressionCues, durationMs, startedAt: ctx.currentTime }
    setIsSpeaking(true)
    source.start()
  }, [context])
  useEffect(() => {
    playNextRef.current = playNext // dipanggil dari onended potongan sebelumnya
  }, [playNext])

  // Mulai aliran kalimat. false = autoplay diblokir browser: tidak ada suara untuk balasan ini (ketuk untuk mengaktifkan).
  const beginStream = useCallback(() => {
    stop()
    pendingRef.current = null
    if (context().state !== 'running') {
      setNeedsUnlock(true)
      return false
    }
    streamRef.current = { chunks: [], decoding: Promise.resolve(), spoken: '', open: true }
    return true
  }, [context, stop])

  // Tambahkan satu kalimat: { audio: ArrayBuffer, visemes, charEndMs, text, expressionSegments, fallbackExpression }.
  // Diputar berurutan setelah kalimat sebelumnya. Promise-nya ditolak bila audio tidak bisa didekode.
  const pushChunk = useCallback((speech) => {
    const stream = streamRef.current
    if (!stream) return Promise.resolve()
    stream.decoding = stream.decoding.then(async () => {
      const buffer = await context().decodeAudioData(speech.audio)
      if (streamRef.current !== stream) return // dihentikan selama mendekode
      stream.chunks.push({ ...speech, buffer })
      playNext()
    })
    return stream.decoding
  }, [context, playNext])

  // Tidak ada kalimat lagi. Teks yang sudah terucap tetap tampil sampai potongan terakhir habis (getCaption lalu null).
  const endStream = useCallback(() => {
    const stream = streamRef.current
    if (!stream) return
    stream.open = false
    stream.decoding.then(
      () => {
        if (streamRef.current === stream && !sourceRef.current && !stream.chunks.length) streamRef.current = null
      },
      () => {},
    )
  }, [])

  // Dibaca tiap frame oleh avatar. null = diam; viseme null di antara cue (jeda) atau bila cue tidak ada (hasCues false).
  const getSpeech = useCallback(() => {
    const analyser = analyserRef.current
    const playing = playingRef.current
    if (!analyser || !playing) return null
    const data = dataRef.current
    analyser.getFloatTimeDomainData(data)
    let sum = 0
    for (let i = 0; i < data.length; i += 1) sum += data[i] * data[i]
    const level = Math.min(1, Math.sqrt(sum / data.length) * 4)
    const ms = (ctxRef.current.currentTime - playing.startedAt) * 1000
    const cue = playing.visemes.find((c) => ms >= c.start_ms && ms < c.end_ms)
    return { level, viseme: cue?.viseme ?? null, hasCues: playing.visemes.length > 0 }
  }, [])

  // Bagian teks yang sudah terucap (subtitle); null bila tidak sedang bicara.
  // Tanpa waktu per huruf, teks dimunculkan sebanding dengan durasi audio.
  // Pada aliran: jeda antarkalimat dan masa menunggu kalimat berikutnya mengembalikan teks yang sudah terucap (bukan null).
  const getCaption = useCallback(() => {
    const playing = playingRef.current
    if (!playing) return streamRef.current ? streamRef.current.spoken : null
    if (!playing.text) return null
    const ms = (ctxRef.current.currentTime - playing.startedAt) * 1000
    const { charEndMs, text } = playing
    let count = 0
    if (charEndMs.length) while (count < charEndMs.length && charEndMs[count] <= ms) count += 1
    else count = Math.round((text.length * ms) / playing.durationMs)
    return (playing.prefix || '') + text.slice(0, count)
  }, [])

  // Ekspresi wajah sesuai posisi suara saat ini; null bila tidak sedang bicara.
  const getExpression = useCallback(() => {
    const playing = playingRef.current
    if (!playing) return null
    const ms = (ctxRef.current.currentTime - playing.startedAt) * 1000
    return expressionAtTime(playing.expressionCues, ms)
  }, [])

  useEffect(() => () => {
    sourceRef.current?.stop()
    ctxRef.current?.close()
  }, [])

  return { speak, beginStream, pushChunk, endStream, stop, unlock, contextState, getSpeech, getCaption, getExpression, isSpeaking, needsUnlock }
}
