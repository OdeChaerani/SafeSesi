import { useId, useRef, useState } from 'react'
import { useOutsidePointerDown } from '../../hooks/useOutsidePointerDown'
import TextSizeOptions from '../ui/TextSizeOptions'

export default function TextSizeControl() {
  const [isOpen, setIsOpen] = useState(false)
  const rootRef = useRef(null)
  const buttonRef = useRef(null)
  const panelId = useId()
  useOutsidePointerDown(isOpen, [rootRef], () => setIsOpen(false))

  return (
    <div ref={rootRef} className="relative shrink-0" onBlur={(event) => {
      if (event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setIsOpen(false)
    }} onKeyDown={(event) => {
      if (event.key === 'Escape') {
        event.stopPropagation()
        setIsOpen(false)
        buttonRef.current?.focus()
      }
    }}>
      <button ref={buttonRef} data-tour="topbar-teks" type="button" aria-label="Atur ukuran teks" aria-expanded={isOpen} aria-controls={panelId} onClick={() => setIsOpen((open) => !open)} className={`h-10 w-10 flex items-center justify-center rounded-full cursor-pointer transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white ${isOpen ? 'bg-white/20 text-white' : 'bg-white/10 text-brand-on hover:bg-white/20'}`}>
        <span className="material-symbols-outlined !text-[20px]" aria-hidden="true">text_fields</span>
      </button>
      {isOpen && (
        <div id={panelId} role="group" aria-label="Ukuran teks" data-tour="topbar-teks-panel" className="ss-menu fixed right-4 top-[4.75rem] sm:absolute sm:right-0 sm:top-full sm:mt-4 z-50 w-max max-w-[calc(100vw-2rem)] rounded-2xl border border-slate-200 bg-white p-1.5 text-ink shadow-xl">
          <TextSizeOptions />
        </div>
      )}
    </div>
  )
}
