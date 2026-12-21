import { useEffect, useRef, useState } from 'react'
import Button from '../ui/Button'
import CloseButton from '../ui/CloseButton'

// Ambang "terdengar" sama dengan penolakan rekaman hening di usePushToTalk.
const HEARD_RMS = 0.015

const getStream = (constraints) =>
  navigator.mediaDevices?.getUserMedia(constraints) ?? Promise.reject(new Error('unsupported'))

/**
 * Cek perangkat sebelum masuk sesi: pratinjau wajah dan uji mikrofon. Tidak ada yang direkam atau disimpan.
 * Latihan kelas mewajibkan kamera: tombol mulai terkunci sampai pratinjau tampil. Selain itu tombol tetap aktif tanpa izin.
 * Perangkat dilepas saat modal ditutup.
 */
export default function DeviceCheckModal({ confirmLabel, isClass, isStarting, onConfirm, onClose }) {
  const [camera, setCamera] = useState('waiting') // waiting | ready | blocked
  const [mic, setMic] = useState('waiting') // waiting | ready | heard | blocked
  const dialogRef = useRef(null)
  const videoRef = useRef(null)
  const levelRef = useRef(null)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog.open) dialog.showModal()
    return () => dialog.close() // close() mengembalikan fokus ke tombol pemicu
  }, [])

  useEffect(() => {
    let isCancelled = false
    const streams = []
    let audioContext
    let frame = 0
    const keep = (stream) => {
      if (isCancelled) stream.getTracks().forEach((track) => track.stop())
      else streams.push(stream)
      return !isCancelled
    }

    // Diminta terpisah agar satu perangkat yang gagal tidak menggagalkan yang lain.
    getStream({ video: { width: 320, height: 240 } })
      .then((stream) => {
        if (!keep(stream)) return
        videoRef.current.srcObject = stream
        setCamera('ready')
      })
      .catch(() => !isCancelled && setCamera('blocked'))

    getStream({ audio: true })
      .then(async (stream) => {
        if (!keep(stream)) return
        audioContext = new AudioContext()
        await audioContext.resume().catch(() => {})
        if (isCancelled) return
        const analyser = audioContext.createAnalyser()
        analyser.fftSize = 1024
        audioContext.createMediaStreamSource(stream).connect(analyser)
        const samples = new Float32Array(analyser.fftSize)
        setMic('ready')
        const measure = () => {
          analyser.getFloatTimeDomainData(samples)
          const rms = Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length)
          // Diubah langsung di DOM agar tidak render ulang setiap frame.
          if (levelRef.current) levelRef.current.style.transform = `scaleX(${Math.min(1, rms * 8)})`
          if (rms >= HEARD_RMS) setMic('heard')
          frame = requestAnimationFrame(measure)
        }
        measure()
      })
      .catch(() => !isCancelled && setMic('blocked'))

    return () => {
      isCancelled = true
      cancelAnimationFrame(frame)
      streams.forEach((stream) => stream.getTracks().forEach((track) => track.stop()))
      audioContext?.close()
    }
  }, [])

  const requestClose = () => {
    if (!isStarting) onClose()
  }

  const micText = {
    waiting: 'Menunggu izin mikrofon...',
    ready: 'Coba ucapkan sesuatu',
    heard: 'Suara terdengar',
    blocked: 'Mikrofon tidak bisa dipakai. Izinkan mikrofon di browser, lalu buka lagi cek ini.',
  }[mic]

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="cek-perangkat"
      className="ss-modal ss-fade-up"
      onCancel={(e) => {
        e.preventDefault()
        requestClose()
      }}
      onClose={() => {
        if (!dialogRef.current?.open) requestClose() // ditutup paksa oleh browser
      }}
    >
      <div className="bg-white text-ink p-5 flex flex-col gap-4">
        <div className="flex items-center gap-3">
          <span className="w-11 h-11 shrink-0 rounded-full bg-brand-line text-ink flex items-center justify-center">
            <span className="material-symbols-outlined !text-[22px]" aria-hidden="true">videocam</span>
          </span>
          <h2 id="cek-perangkat" className="text-lg font-bold font-display">Cek kamera dan mikrofon</h2>
          <CloseButton disabled={isStarting} onClick={requestClose} className="ml-auto" />
        </div>

        <div className="relative aspect-video rounded-2xl bg-slate-900 overflow-hidden flex items-center justify-center">
          <video
            ref={videoRef}
            autoPlay
            muted
            playsInline
            aria-label="Pratinjau kamera"
            className={`w-full h-full object-cover -scale-x-100 ${camera === 'ready' ? '' : 'invisible'}`}
          />
          {camera !== 'ready' && (
            <p role="status" className="absolute px-4 text-center text-xs text-slate-200">
              {camera === 'waiting' ? 'Menunggu izin kamera...' : isClass ? 'Kamera wajib untuk latihan kelas. Izinkan kamera di browser, lalu buka lagi cek ini.' : 'Kamera tidak bisa dipakai. Sesi tetap bisa dimulai.'}
            </p>
          )}
        </div>

        <div className="flex flex-col gap-2 rounded-2xl bg-slate-50 p-3">
          <p aria-live="polite" className={`flex items-center gap-1.5 text-xs font-semibold ${mic === 'heard' ? 'text-emerald-700' : 'text-slate-700'}`}>
            <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">
              {mic === 'heard' ? 'check_circle' : mic === 'blocked' ? 'mic_off' : 'mic'}
            </span>
            {micText}
          </p>
          <div className="h-2 rounded-full bg-slate-200 overflow-hidden" aria-hidden="true">
            <div ref={levelRef} className="h-full origin-left bg-emerald-500" style={{ transform: 'scaleX(0)' }} />
          </div>
        </div>

        <ul aria-label="Privasi" className={`grid gap-2 ${isClass ? 'grid-cols-3' : 'grid-cols-2'}`}>
          {[
            ['face', 'bg-cream', 'Saat sesi', 'Ekspresi wajah diamati'],
            ['shield', 'bg-brand-soft', 'Gambar tidak dikirim', 'Hanya label, skor, dan waktu disimpan'],
            ...(isClass ? [['visibility', 'bg-pink-soft', 'Dosen kelas', 'Bisa melihat pengamatan suara dan wajah']] : []),
          ].map(([icon, tone, title, text]) => (
            <li key={icon} className={`rounded-2xl p-3 flex flex-col items-center gap-1 text-center text-ink ${tone}`}>
              <span className="material-symbols-outlined !text-[22px]" aria-hidden="true">{icon}</span>
              <p className="text-xs font-bold leading-tight">{title}</p>
              <p className="text-[11px] text-slate-700 leading-snug">{text}</p>
            </li>
          ))}
        </ul>
        <p className="text-center text-[11px] text-slate-600">Pengecekan ini tidak direkam atau disimpan.</p>

        <Button iconRight="play_arrow" className="w-full min-h-10" loading={isStarting} disabled={isClass && camera !== 'ready'} onClick={onConfirm}>
          {isStarting ? 'Menyiapkan...' : confirmLabel}
        </Button>
      </div>
    </dialog>
  )
}
