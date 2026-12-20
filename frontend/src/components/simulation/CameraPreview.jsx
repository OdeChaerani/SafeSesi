import { useEffect, useRef, useState } from 'react'
import { CAMERA_HEIGHT_PX, CAMERA_WIDTH_PX } from '../../services/face/thresholds'

// Pratinjau kamera mahasiswa. Videonya tidak direkam dan tidak dikirim; analisis ekspresi (jika diizinkan) berjalan
// di browser. onCamera({ video }) saat kamera aktif, ({ denied: true }) bila izin ditolak, (null) saat dimatikan.
export default function CameraPreview({ onCamera }) {
  const videoRef = useRef(null)
  const [error, setError] = useState(null)
  const onCameraRef = useRef(onCamera)
  useEffect(() => {
    onCameraRef.current = onCamera
  })

  useEffect(() => {
    let stream
    let cancelled = false
    const fail = (message) => {
      if (cancelled) return
      setError(message)
      onCameraRef.current?.({ denied: true })
    }
    if (!navigator.mediaDevices?.getUserMedia) {
      Promise.resolve().then(() => fail('Browser ini tidak mendukung kamera.'))
      return () => {
        cancelled = true
      }
    }
    navigator.mediaDevices
      .getUserMedia({ video: { width: { ideal: CAMERA_WIDTH_PX }, height: { ideal: CAMERA_HEIGHT_PX } }, audio: false })
      .then((s) => {
        if (cancelled) return s.getTracks().forEach((t) => t.stop())
        stream = s
        // Izin dicabut atau kamera dilepas di tengah sesi.
        s.getVideoTracks()[0].onended = () => fail('Kamera terputus.')
        if (videoRef.current) {
          videoRef.current.srcObject = s
          onCameraRef.current?.({ video: videoRef.current })
        }
      })
      .catch(() => fail('Kamera tidak bisa dibuka. Periksa izin kamera di browser.'))
    return () => {
      cancelled = true
      onCameraRef.current?.(null)
      stream?.getTracks().forEach((t) => t.stop())
    }
  }, [])

  if (error) {
    return (
      <div className="w-full h-full flex flex-col items-center justify-center gap-1 text-center px-2" role="alert">
        <span className="material-symbols-outlined text-lg text-slate-400">videocam_off</span>
        <span className="text-[10px] text-slate-600 leading-snug">{error}</span>
      </div>
    )
  }
  return <video ref={videoRef} autoPlay muted playsInline className="w-full h-full object-cover -scale-x-100" aria-label="Pratinjau kamera" />
}
