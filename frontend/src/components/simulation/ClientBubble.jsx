import { useEffect, useRef } from 'react'

const SHAPE = 'bg-brand-soft border-2 border-white shadow-lg'

// Gelembung pikir klien terbaru di samping avatar, agar konselor tetap melihat avatar tanpa membuka transkrip.
export default function ClientBubble({ message, anchor }) {
  const ref = useRef(null)

  useEffect(() => {
    if (ref.current) ref.current.scrollTop = ref.current.scrollHeight
  }, [message.text])

  return (
    <div
      data-tour="sim-bubble"
      className="absolute z-20 w-[min(45%,18rem)] pointer-events-none ss-fade-up"
      style={anchor ? { left: `${anchor.x}%`, top: `${anchor.y}%` } : { left: '50%', top: '7rem' }}
    >
      <div className={`relative rounded-[1.75rem] ${SHAPE}`}>
        <div ref={ref} className="select-text max-h-[50vh] overflow-y-auto px-5 py-3.5 text-ink text-xs md:text-[13px] leading-relaxed pointer-events-auto">
          <p className="text-[10px] font-bold text-amber-700 mb-0.5">{message.name}</p>
          {message.text}
          {message.isTyping && (
            <span className="inline-flex items-center">
              {!message.text && <span className="text-slate-400 italic text-[11px] mr-1">Sedang menjawab</span>}
              <span className="inline-block w-1.5 h-3.5 bg-accent rounded-xs animate-pulse align-middle ml-0.5" aria-hidden="true" />
            </span>
          )}
        </div>
        {/* Buntut berupa dua lingkaran kecil yang menurun ke arah avatar (kiri bawah). */}
        <span aria-hidden="true" className={`absolute -bottom-3 left-5 w-3.5 h-3.5 rounded-full ${SHAPE}`} />
        <span aria-hidden="true" className={`absolute -bottom-6 left-2 w-2.5 h-2.5 rounded-full ${SHAPE}`} />
      </div>
    </div>
  )
}
