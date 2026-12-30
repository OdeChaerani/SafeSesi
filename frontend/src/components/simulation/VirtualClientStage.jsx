import { lazy, Suspense, useCallback, useRef, useState } from 'react'
import useFaceObservation from '../../hooks/useFaceObservation'
import AvatarErrorBoundary from './AvatarErrorBoundary'
import CameraPreview from './CameraPreview'
import ClientBubble from './ClientBubble'
import ToolbarDropdown from './ToolbarDropdown'
import TranscriptPanel from './TranscriptPanel'
import CloseButton from '../ui/CloseButton'
import ListeningPanel from './ListeningPanel'
import RecordingBar from './RecordingBar'
import VoiceInput from './VoiceInput'
import { avatarUrl } from '../../utils/avatarModels'
import { ALLOW_TYPING } from '../../config'
import roomImage from '../../assets/background.png'
import Tooltip from '../ui/Tooltip'
import tableImage from '../../assets/table.png' // lapisan transparan seukuran latar: meja & vas di depan klien

// Three.js cukup besar; dimuat terpisah hanya di halaman simulasi.
const ClientAvatar = lazy(() =>
  import('./ClientAvatar').catch((error) => {
    error.isChunkError = true // dibedakan oleh AvatarErrorBoundary
    throw error
  }),
)

// Latihan mandiri tetap berjalan tanpa kamera (latihan kelas tidak); model wajah yang gagal dimuat tidak menghentikan keduanya.
const FACE_STATUS_TEXT = {
  idle: 'Pengamatan ekspresi wajah belum aktif.',
  loading: 'Menyiapkan pengamatan ekspresi wajah...',
  on: 'Pengamatan ekspresi wajah aktif. Gambar tidak dikirim; hanya label ekspresinya.',
  denied: 'Kamera tidak diizinkan, jadi ekspresi wajah tidak diamati.',
  error: 'Pengamatan ekspresi wajah tidak bisa dijalankan. Latihan tetap berjalan.',
}

export default function VirtualClientStage({
  client,
  onSendMessage,
  isProcessing = false,
  isEnding = false, // sesi sedang/sudah diakhiri: pengamatan wajah berhenti mengambil frame
  messages = [],
  sessionId,
  getElapsedMs = () => 0,
  voice,
  expression = 'neutral',
  cameraLocked = false, // latihan kelas: kamera wajib menyala; tanpa kamera, giliran tidak bisa dikirim
  practice = false, // ruang latihan pengantar: kamera hanya pratinjau, tanpa pengamatan wajah
}) {
  const [openPanel, setOpenPanel] = useState(null) // 'bio' | 'cam' | null: satu dropdown kiri saja
  const togglePanel = (panel) => setOpenPanel((open) => (open === panel ? null : panel))
  const [isTranscriptOpen, setIsTranscriptOpen] = useState(false)
  const [headAnchor, setHeadAnchor] = useState(null) // letak sisi kepala klien di panggung (%)
  const lastClient = messages.findLast((m) => m.sender === 'client')
  // Gelembung tetap ada sampai klien mulai menjawab lagi; tidak hilang saat konselor mengirim.
  const showBubble = !isTranscriptOpen && Boolean(lastClient)
  const [isCamActive, setIsCamActive] = useState(true)
  const [camera, setCamera] = useState(null)
  const faceStatus = useFaceObservation({ sessionId, getElapsedMs, camera: practice ? null : camera, paused: isEnding })

  const cameraMissing = cameraLocked && !camera?.video
  const inputLocked = isProcessing || cameraMissing

  const [inputText, setInputText] = useState('')
  const [isReviewingVoice, setIsReviewingVoice] = useState(false)
  const voiceInputRef = useRef(null)
  const [voiceStatus, setVoiceStatus] = useState(null) // pesan status dan apakah bilah rekam tampil
  // Hasil rekaman masuk ke kotak teks agar typo bisa diperbaiki. Harus stabil (dipakai di efek VoiceInput).
  const handleReviewChange = useCallback((text) => {
    setIsReviewingVoice(text !== null)
    setInputText(text ?? '')
  }, [])
  const getLevel = useCallback(() => voiceInputRef.current?.getLevel() ?? 0, [])
  const recording = Boolean(voiceStatus?.recording)
  const listening = Boolean(voiceStatus?.listening) // masih menangkap suara (belum diselesaikan)
  const canSend = !inputLocked && Boolean(inputText.trim())
  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!canSend) return
    voice?.unlock() // klik kirim = interaksi pengguna, audio klien boleh diputar setelahnya
    const text = inputText.trim()
    if (isReviewingVoice) return voiceInputRef.current?.send(text)
    setInputText('')
    if (!(await onSendMessage(text))) setInputText(text) // gagal terkirim: ketikan dikembalikan
  }

  const voiceInput = (
    <VoiceInput
      ref={voiceInputRef}
      sessionId={sessionId}
      getElapsedMs={getElapsedMs}
      onSend={onSendMessage}
      onPress={() => {
        voice?.unlock()
        setInputText('') // kosongkan agar status terlihat
      }}
      onStatus={setVoiceStatus}
      onReviewChange={handleReviewChange}
      disabled={inputLocked}
      sendOnStop={!ALLOW_TYPING}
      large={!ALLOW_TYPING}
    />
  )

  return (
    <div
      className="flex-1 flex flex-col items-center justify-between p-4 md:p-6 relative overflow-hidden select-none" // select-none: Ctrl+A atau seret tidak menyorot gambar avatar dan ruangan
      // Latar dan meja dipotong dengan cara yang sama (cover, rata bawah) agar posisinya tetap sejajar.
      style={{ background: `url(${roomImage}) center bottom / cover no-repeat, #f4efe7` }}
    >

      {showBubble && <ClientBubble message={lastClient} anchor={headAnchor} />}

      {/* Kiri atas: Info Klien & Kamera; kanan atas: Transkrip (semua berupa dropdown) */}
      <div className="absolute top-8 left-4 z-30 flex items-center gap-2">
        <ToolbarDropdown tour="sim-info" tourContent="sim-info-isi"
          icon="badge"
          label="Klien"
          title="Profil Klien"
          open={openPanel === 'bio'}
          onToggle={() => togglePanel('bio')}
        >
          <div className="flex flex-col gap-1.5 text-[11px]">
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500 font-medium shrink-0">Nama:</span>
              <span className="font-bold text-ink truncate text-right">
                {client.name}
              </span>
            </div>
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500 font-medium shrink-0">Usia &amp; Gender:</span>
              <span className="font-semibold text-slate-700 truncate text-right">
                {client.age} th · {client.gender}
              </span>
            </div>
            <div className="flex justify-between items-center gap-2">
              <span className="text-slate-500 font-medium shrink-0">Pekerjaan:</span>
              <span className="font-semibold text-slate-700 truncate text-right" title={client.role}>
                {client.role}
              </span>
            </div>
            {client.problem && (
              <div className="flex flex-col gap-1">
                <span className="text-slate-500 font-medium">Ringkasan:</span>
                <p className="p-2 rounded-lg text-[10px] leading-relaxed text-slate-600 bg-slate-50 border border-slate-200/80 max-h-28 overflow-y-auto">{client.problem}</p>
              </div>
            )}
            {client.changeTarget && (
              <div className="flex flex-col gap-1">
                <span className="text-slate-500 font-medium">Target perubahan:</span>
                <p className="p-2 rounded-lg text-[10px] leading-relaxed text-slate-600 bg-slate-50 border border-slate-200/80 max-h-28 overflow-y-auto">{client.changeTarget}</p>
                {/* BRD: konteks perubahan bukan tujuan yang sudah disepakati. */}
                <p className="text-[10px] text-slate-500">Belum menjadi tujuan yang disepakati klien.</p>
              </div>
            )}
          </div>
        </ToolbarDropdown>

        <div className="hidden md:block">
          <ToolbarDropdown
            icon={isCamActive ? 'videocam' : 'videocam_off'}
            label="Kamera"
            tour="sim-kamera"
            tourContent="sim-kamera-isi"
            open={openPanel === 'cam'}
            onToggle={() => togglePanel('cam')}
            width="w-52"
            headerAction={
              !cameraLocked && (
              <Tooltip text={isCamActive ? 'Matikan kamera' : 'Nyalakan kamera'} decorative focusable={false}><button
                type="button"
                onClick={() => setIsCamActive((prev) => !prev)}
                aria-label={isCamActive ? 'Matikan kamera' : 'Nyalakan kamera'}
                className="w-7 h-7 rounded-full bg-white text-brand border border-slate-200 flex items-center justify-center cursor-pointer hover:bg-slate-100 outline-none focus-visible:ring-2 focus-visible:ring-brand"
              >
                <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">
                  {isCamActive ? 'videocam' : 'videocam_off'}
                </span>
              </button></Tooltip>
              )
            }
            keepMounted // kamera tetap menyala saat dropdown ditutup (untuk pengamatan ekspresi)
            indicator={<span className={`w-1.5 h-1.5 rounded-full ${isCamActive ? 'bg-emerald-500' : 'bg-slate-300'} ${camera?.denied ? '!bg-rose-500' : ''}`} />}
          >
          {/* Pratinjau saja, tidak direkam. */}
          <div className="w-full h-32 rounded-xl bg-slate-100 flex items-center justify-center relative overflow-hidden">
            {isCamActive ? (
              <CameraPreview onCamera={setCamera} />
            ) : (
              <span className="material-symbols-outlined text-lg text-slate-400" aria-hidden="true">
                videocam_off
              </span>
            )}
          </div>
          {/* Keterangan hanya tampil bila pengamatan gagal; keadaan lain tetap dibacakan pembaca layar. */}
          <p aria-live="polite" className={faceStatus === 'error' ? 'mt-1.5 text-[10px] leading-snug text-slate-500' : 'sr-only'}>
            {FACE_STATUS_TEXT[faceStatus]}
          </p>
          </ToolbarDropdown>
        </div>
      </div>

      <div className="absolute top-8 right-4 z-30">
        <ToolbarDropdown
          icon="forum"
          label="Transkrip"
          tour="sim-transkrip"
          tourContent="sim-transkrip-isi"
          title="Transkrip Sesi"
          open={isTranscriptOpen}
          onToggle={() => setIsTranscriptOpen((prev) => !prev)}
          align="right"
          width="w-[360px]"
        >
          <TranscriptPanel messages={messages} />
        </ToolbarDropdown>
      </div>

      {/* Klien duduk di seberang meja: latar (seluruh halaman) -> avatar -> gambar meja di depan */}
      <div className="absolute inset-0 z-10">
        {/* Penanda area avatar untuk pengenalan; hanya di ruang latihan. */}
        {practice && <div data-tour="sim-avatar" aria-hidden="true" className="absolute left-1/2 -translate-x-1/2 top-[6%] h-[78%] w-[min(50%,20rem)] pointer-events-none" />}
        <AvatarErrorBoundary key={avatarUrl(client.avatarFile, client.gender)} url={avatarUrl(client.avatarFile, client.gender)}>
        <Suspense
          fallback={
            <div className="w-full h-full flex items-center justify-center text-slate-500 text-xs" role="status">
              Memuat klien…
            </div>
          }
        >
          <ClientAvatar url={avatarUrl(client.avatarFile, client.gender)} getSpeech={voice?.getSpeech} getExpression={voice?.getExpression} expression={expression} listening={recording || Boolean(voiceStatus?.message) || isProcessing} onHeadScreen={setHeadAnchor} />
        </Suspense>
        </AvatarErrorBoundary>
      </div>
      <img
        src={tableImage}
        alt=""
        aria-hidden="true"
        className="absolute inset-0 w-full h-full object-cover object-bottom z-[15] pointer-events-none origin-top scale-[1.08]"
      />
      {voice?.needsUnlock && (
        <button
          type="button"
          onClick={() => voice.unlock()}
          className="absolute bottom-28 left-1/2 -translate-x-1/2 z-30 flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-accent text-brand text-xs font-bold shadow-xl hover:bg-accent-light active:scale-95 transition cursor-pointer"
        >
          <span className="material-symbols-outlined text-[18px]">volume_up</span>
          Putar suara klien
        </button>
      )}
      <div className="flex-1" />

      {cameraMissing && (
        <div role="alert" className="relative z-30 mb-2 flex flex-col items-center gap-2 rounded-2xl border border-amber-200 bg-white px-4 py-3 text-center text-xs text-ink shadow-xl">
          <p className="font-semibold">
            {camera?.denied ? 'Kamera wajib untuk latihan kelas. Izinkan atau pasang kamera, lalu muat ulang halaman.' : 'Menunggu kamera...'}
          </p>
          {camera?.denied && (
            <button type="button" onClick={() => window.location.reload()} className="min-h-10 rounded-full bg-accent px-4 font-bold text-brand cursor-pointer">
              Muat ulang
            </button>
          )}
        </div>
      )}

      {/* Input konselor: suara (satu rekaman = satu giliran). Kotak ketik hanya di development. */}
      <div className="relative w-full max-w-xl z-20 pb-3 px-4">
        <form
          data-tour={ALLOW_TYPING ? 'sim-input' : undefined}
          onSubmit={handleSubmit}
          className={
            ALLOW_TYPING
              ? 'relative flex items-center gap-2 bg-white border border-slate-200 rounded-full p-1.5 shadow-lg'
              : 'relative flex flex-col items-center gap-2'
          }
        >
          {ALLOW_TYPING && recording && <RecordingBar getLevel={getLevel} onCancel={() => voiceInputRef.current?.cancel()} />}
          {ALLOW_TYPING && !recording && (
            <input
              type="text"
              value={inputText}
              onChange={(e) => {
                setInputText(e.target.value)
                // Kotak dikosongkan = rekaman dibuang; ketikan berikutnya menjadi giliran ketikan.
                if (!e.target.value && isReviewingVoice) voiceInputRef.current?.dismiss()
              }}
              disabled={inputLocked}
              aria-label="Respons konselor"
              placeholder={voiceStatus?.message ?? 'Ketik respons atau tekan mikrofon…'}
              className="flex-1 min-w-0 h-11 bg-slate-50 border border-slate-200 rounded-full px-4 text-xs md:text-sm text-ink placeholder-slate-400 focus:outline-none focus:border-accent focus:bg-white transition"
            />
          )}
          {!ALLOW_TYPING && listening && <ListeningPanel label="Mendengarkan..." getLevel={getLevel} />}
          <div data-tour={ALLOW_TYPING ? undefined : 'sim-input'} className={ALLOW_TYPING ? 'contents' : 'flex items-center gap-3'}>
            {/* Tombol mikrofon tetap di tempatnya (ikon jadi centang = selesai dan kirim); ✕ membuang rekaman. Struktur tetap agar VoiceInput tidak dibuat ulang. */}
            <div className={ALLOW_TYPING ? 'contents' : 'relative'}>
              {!ALLOW_TYPING && listening && (
                <CloseButton
                  label="Batalkan rekaman"
                  onClick={() => voiceInputRef.current?.cancel()}
                  className="absolute right-full top-1/2 mr-5 -translate-y-1/2 h-12 w-12 bg-white shadow-lg"
                />
              )}
              {voiceInput}
            </div>
            {(ALLOW_TYPING || (!recording && inputText)) && (
              <button
                type={recording ? 'button' : 'submit'}
                onClick={recording ? () => voiceInputRef.current?.stopAndSend() : undefined}
                disabled={!recording && !canSend}
                aria-label={recording ? 'Selesai bicara dan kirim' : 'Kirim respons'}
                className="justify-center w-11 h-11 rounded-full bg-accent hover:bg-accent-light disabled:opacity-50 disabled:cursor-not-allowed text-brand font-bold text-xs flex items-center gap-1 transition shadow-sm cursor-pointer shrink-0"
              >
                <span className="material-symbols-outlined text-base">send</span>
              </button>
            )}
          </div>
          {/* Hasil rekaman yang gagal terkirim: teksnya tampil di sini, kirim ulang lewat tombol kirim. */}
          {!ALLOW_TYPING && !recording && inputText && (
            <p className="max-w-full truncate rounded-full bg-white px-3.5 py-1.5 text-xs font-semibold text-ink shadow-lg">{inputText}</p>
          )}
        </form>
      </div>
    </div>
  )
}
