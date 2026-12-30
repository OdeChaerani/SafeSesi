import { useEffect, useRef, useState } from 'react'
import { postConsent, postFaceFrames } from '../services/face/api'
import { topExpression } from '../services/face/labels'
import { assessFrame, cropRgb, rgbaToRgb } from '../services/face/preprocess'
import { FACE_SAMPLE_INTERVAL_MS } from '../services/face/thresholds'

const FLUSH_EVERY = 10
// Model dan runtime-nya (puluhan MB) dimuat hanya saat pengamatan wajah benar-benar mulai.
let runtime = null
const loadRuntime = () => (runtime ??= Promise.all([import('../services/face/detector'), import('../services/face/classifier')]))
// Bila uji di perangkat nyata menunjukkan tersendat, tempuh berurutan (belum diaktifkan; sampling tidak boleh turun
// hanya saat avatar bicara, karena saat itu mahasiswa mendengarkan dan ekspresinya tetap perlu diamati):
//  1. pindahkan pengambilan + pemotongan frame ke worker (ImageBitmap/OffscreenCanvas); kini hanya inferensi ONNX di worker.
//  2. jadwalkan klasifikasi saat idle (requestIdleCallback) tanpa menghilangkan frame.
//  3. ubah FACE_SAMPLE_INTERVAL_MS (bawaan 1000) di thresholds.py dan thresholds.js; berlaku untuk seluruh sesi.
const MAX_BUFFER = 300 // shortcut: bila server tidak terjangkau lama, frame tertua dibuang; naikkan bila sesi panjang tanpa jaringan

// Pengiriman yang tertunda harus selesai sebelum sesi diakhiri (server menolak data untuk sesi yang sudah selesai).
let activeFlush = null
export const flushFaceObservations = () => (activeFlush ? activeFlush() : Promise.resolve())

/**
 * Pengamatan ekspresi wajah, 1 frame per detik, seluruhnya di browser (Rubrik 2.6).
 * camera = { video } saat kamera aktif, { denied: true } saat izin ditolak, null saat tidak ada.
 * Kamera ditolak atau model gagal dimuat tidak menghentikan latihan; hasilnya status 'denied' atau 'error'.
 * status: idle | loading | on | denied | error
 */
export default function useFaceObservation({ sessionId, getElapsedMs, camera, paused = false }) {
  const [status, setStatus] = useState('idle')
  const getElapsedRef = useRef(getElapsedMs)
  const pausedRef = useRef(paused)
  useEffect(() => {
    getElapsedRef.current = getElapsedMs
    pausedRef.current = paused
  })
  const consentRef = useRef(null) // true/false yang sudah tercatat pada sesi ini

  const video = camera?.video ?? null
  const denied = Boolean(camera?.denied)

  useEffect(() => {
    if (!denied || consentRef.current === false) return
    consentRef.current = false
    postConsent('camera', false).catch(() => {}) // pencatatan gagal tidak mengganggu latihan
    setStatus('denied')
  }, [denied])

  useEffect(() => {
    if (!video) return undefined
    let alive = true
    let busy = false
    let sending = null
    const buffer = []
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('2d', { willReadFrequently: true })

    const flush = async () => {
      while (sending) await sending.catch(() => {})
      if (!buffer.length) return
      const batch = buffer.splice(0, 60)
      sending = postFaceFrames(sessionId, batch)
        .catch((err) => {
          buffer.unshift(...batch) // dicoba lagi pada pengiriman berikutnya
          buffer.splice(0, Math.max(0, buffer.length - MAX_BUFFER))
          throw err
        })
        .finally(() => {
          sending = null
        })
      await sending
    }

    const sample = async () => {
      if (busy || !alive || pausedRef.current || video.readyState < 2 || !video.videoWidth) return
      busy = true
      try {
        const time = Math.round(getElapsedRef.current())
        canvas.width = video.videoWidth
        canvas.height = video.videoHeight
        context.drawImage(video, 0, 0)
        const [{ detectFaces }, { classifyFace }] = await loadRuntime()
        const faces = await detectFaces(canvas)
        const result = assessFrame(faces)
        const frame = {
          time_ms: time,
          usable: result.usable,
          note: result.reason,
          expression: null,
          score: null,
          scores: null,
          detection_confidence: result.confidence,
          face_count: result.faceCount,
        }
        if (result.usable) {
          const image = context.getImageData(0, 0, canvas.width, canvas.height)
          const crop = cropRgb(rgbaToRgb(image.data, canvas.width, canvas.height), canvas.width, canvas.height, result.face.box)
          const { scores } = await classifyFace(crop.rgb, crop.width, crop.height)
          Object.assign(frame, { scores }, { ...topExpression(scores) })
        }
        if (!alive || pausedRef.current) return // frame yang selesai setelah sesi diakhiri akan ditolak server
        buffer.push(frame)
        setStatus('on')
        if (buffer.length >= FLUSH_EVERY) flush().catch(() => {})
      } catch {
        if (alive) setStatus('error') // model gagal dimuat atau dijalankan; latihan tetap berjalan
        alive = false
      } finally {
        busy = false
      }
    }

    const start = async () => {
      if (consentRef.current !== true) {
        try {
          await postConsent('camera', true)
          consentRef.current = true
        } catch {
          setStatus('error')
          return
        }
      }
      if (!alive) return
      setStatus('loading')
    }
    let timer = null
    start().then(() => {
      if (alive && consentRef.current === true) timer = setInterval(sample, FACE_SAMPLE_INTERVAL_MS)
    })
    activeFlush = flush

    return () => {
      alive = false
      clearInterval(timer)
      flush().catch(() => {})
      if (activeFlush === flush) activeFlush = null
      setStatus('idle')
    }
  }, [video, sessionId])

  return status
}
