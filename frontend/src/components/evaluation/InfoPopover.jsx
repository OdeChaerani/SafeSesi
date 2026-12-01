import { useId, useRef } from 'react'

const WIDTH = 256

/** Ikon ⓘ dengan keterangan yang dibuka lewat klik. Popover bawaan browser: Esc dan klik di luar menutupnya. */
export default function InfoPopover({ label, children }) {
  const id = useId()
  const panel = useRef(null)
  // Dipasang sebelum browser membuka popover: tepat di bawah ikon, tidak keluar dari tepi layar.
  const place = (e) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const left = Math.max(8, Math.min(rect.left, document.documentElement.clientWidth - WIDTH - 8))
    Object.assign(panel.current.style, { left: `${left}px`, top: `${rect.bottom + 6}px` })
  }
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        onClick={place}
        aria-label={label}
        className="w-6 h-6 shrink-0 inline-flex items-center justify-center rounded-full text-[#352f55] cursor-pointer hover:bg-[#ede9fe] focus-visible:ring-2 focus-visible:ring-[#f5b51b] outline-none"
      >
        <span className="material-symbols-outlined !text-[16px]" aria-hidden="true">info</span>
      </button>
      <div
        ref={panel}
        id={id}
        popover="auto"
        style={{ width: WIDTH }}
        className="fixed m-0 inset-auto rounded-lg border-0 bg-[#1e1a34] px-3 py-2 text-left text-[11px] leading-relaxed text-white shadow-lg"
      >
        {children}
      </div>
    </>
  )
}
