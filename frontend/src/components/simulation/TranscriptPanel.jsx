import { useEffect, useRef } from 'react'
import Tooltip from '../ui/Tooltip'

// Isi dropdown Transkrip: percakapan konselor & klien, otomatis bergulir ke pesan terbaru.
export default function TranscriptPanel({ messages = [] }) {
  const containerRef = useRef(null)

  useEffect(() => {
    if (containerRef.current) {
      containerRef.current.scrollTop = containerRef.current.scrollHeight
    }
  }, [messages])

  if (messages.length === 0) {
    return (
      <div className="flex flex-col items-center text-center py-6 px-4">
        <span className="material-symbols-outlined text-2xl text-accent mb-2">forum</span>
        <p className="text-xs font-bold mb-1">Transkrip masih kosong</p>
        <p className="text-[11px] leading-relaxed text-slate-500">
          Sampaikan sapaan atau pertanyaan pembuka lewat suara atau kolom teks.
        </p>
      </div>
    )
  }

  return (
    <div ref={containerRef} className="max-h-[min(60vh,30rem)] overflow-y-auto flex flex-col gap-3 px-2 select-text">
      {messages.map((msg, index) => {
        // Balasan klien yang belum punya kalimat pertama tidak ditampilkan; barisnya muncul bersama teksnya.
        if (msg.isTyping && !msg.text) return null
        const isCounselor = msg.sender === 'counselor'
        return (
          <div key={index} className={`flex flex-col w-full ${isCounselor ? 'items-end' : 'items-start'}`}>
            <div className="flex items-center gap-1.5 mb-1 px-1">
              <span className={`text-[10px] font-bold ${isCounselor ? 'text-brand' : 'text-amber-700'}`}>{msg.name}</span>
              <Tooltip text="Menit:detik sejak sesi dimulai" ><span className="text-[9px] text-slate-400">
                {msg.sentTime ? `mulai bicara ${msg.time} · dikirim ${msg.sentTime}` : msg.time}
                {msg.isTyped && ' · diketik'}
              </span></Tooltip>
            </div>
            <div
              className={`relative max-w-[88%] px-3.5 py-2.5 text-xs md:text-[13px] leading-relaxed rounded-2xl ${
                isCounselor ? 'bg-brand-muted text-white rounded-tr-none' : 'bg-brand-soft text-ink rounded-tl-none'
              }`}
            >
              {/* Moncong di sudut atas, searah pembicara; mewarisi warna gelembung (termasuk mode gelap). */}
              <span
                aria-hidden="true"
                className={`absolute top-0 w-2 h-2.5 bg-inherit ${
                  isCounselor ? '-right-2 [clip-path:polygon(0_0,0_100%,100%_0)]' : '-left-2 [clip-path:polygon(100%_0,100%_100%,0_0)]'
                }`}
              />
              <span>{msg.text}</span>
              {msg.isTyping && (
                <span className="inline-block w-1.5 h-3.5 bg-accent rounded-xs animate-pulse align-middle ml-0.5" aria-hidden="true" />
              )}
            </div>
          </div>
        )
      })}
    </div>
  )
}
