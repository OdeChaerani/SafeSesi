import { Children, useEffect, useId, useRef, useState } from 'react'
import { controlClass } from './controlClass'

const LIST_HEIGHT = 288

/**
 * Dropdown bertema, pengganti <select> dengan pemakaian yang sama: anak berupa <option>, `value`, dan
 * `onChange(e)` dengan e.target.value. Dibuat sendiri karena daftar bawaan browser tidak bisa diberi gaya
 * di semua browser. Popover bawaan menangani klik di luar, Esc, dan tampil di atas dialog.
 */
export default function Select({ size = 'sm', className = '', value, onChange, children, required, ...props }) {
  const listId = useId()
  const buttonRef = useRef(null)
  const listRef = useRef(null)
  const [open, setOpen] = useState(false)
  const [place, setPlace] = useState({})
  const options = Children.toArray(children).map(({ props: o }) => ({
    value: String(o.value),
    label: [o.children].flat().join(''),
    disabled: o.disabled,
  }))
  const selected = options.find((o) => o.value === String(value)) ?? options[0]

  // Posisi daftar dihitung tepat sebelum terbuka; dibuka ke atas bila ruang di bawah kurang.
  const position = () => {
    const r = buttonRef.current.getBoundingClientRect()
    const below = window.innerHeight - r.bottom - 12
    const above = r.top - 12
    const up = below < Math.min(options.length * 40 + 14, LIST_HEIGHT) && above > below
    setPlace({
      ...(up ? { bottom: window.innerHeight - r.top + 4 } : { top: r.bottom + 4 }),
      ...(r.left > window.innerWidth / 2 ? { right: document.documentElement.clientWidth - r.right } : { left: r.left }),
      minWidth: r.width,
      maxHeight: Math.min(up ? above : below, LIST_HEIGHT),
    })
  }

  // Daftar berposisi tetap, jadi ditutup bila halaman digulir atau ukuran jendela berubah.
  useEffect(() => {
    if (!open) return undefined
    const close = (e) => !listRef.current.contains(e.target) && listRef.current.hidePopover()
    window.addEventListener('scroll', close, true)
    window.addEventListener('resize', close)
    return () => {
      window.removeEventListener('scroll', close, true)
      window.removeEventListener('resize', close)
    }
  }, [open])

  const items = () => [...listRef.current.querySelectorAll('[role="option"]:not(:disabled)')]
  const close = () => {
    listRef.current.hidePopover()
    buttonRef.current.focus()
  }
  const choose = (next) => {
    close()
    if (next !== String(value)) onChange?.({ target: { value: next } })
  }

  const onListKeyDown = (e) => {
    const list = items()
    const at = list.indexOf(document.activeElement)
    const letter = e.key.length === 1 && e.key.trim().toLowerCase()
    let next
    if (e.key === 'ArrowDown') next = list[Math.min(at + 1, list.length - 1)]
    else if (e.key === 'ArrowUp') next = list[Math.max(at - 1, 0)]
    else if (e.key === 'Home') next = list[0]
    else if (e.key === 'End') next = list.at(-1)
    else if (letter) next = [...list.slice(at + 1), ...list].find((el) => el.textContent.toLowerCase().startsWith(letter))
    else if (e.key === 'Tab') return close()
    else return undefined
    e.preventDefault()
    return next?.focus()
  }

  return (
    <>
      <button
        {...props}
        ref={buttonRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-required={required || undefined}
        popoverTarget={listId}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return
          e.preventDefault()
          position()
          listRef.current.showPopover()
        }}
        onClick={position}
        className={controlClass(size, `inline-flex items-center justify-between gap-2 text-left cursor-pointer ${className}`)}
      >
        {/* Semua label ditumpuk di satu sel (yang tidak terpilih disembunyikan), jadi lebar tombol mengikuti label
            terpanjang dan tidak berubah-ubah saat pilihan diganti. */}
        <span className="grid min-w-0">
          {options.map((o) => (
            <span key={o.value} className={`col-start-1 row-start-1 truncate ${o.value === selected?.value ? '' : 'invisible'}`}>{o.label}</span>
          ))}
        </span>
        <span className={`material-symbols-outlined shrink-0 !text-[18px] text-slate-500 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true">expand_more</span>
      </button>
      <div
        ref={listRef}
        id={listId}
        popover="auto"
        role="listbox"
        onKeyDown={onListKeyDown}
        onToggle={(e) => {
          const isOpen = e.newState === 'open'
          setOpen(isOpen)
          if (isOpen) (items().find((el) => el.getAttribute('aria-selected') === 'true') ?? items()[0])?.focus()
        }}
        style={place}
        className="fixed inset-auto m-0 overflow-y-auto p-1.5 rounded-2xl border border-slate-200 bg-white shadow-lg"
      >
        {options.map((o) => {
          const active = o.value === selected?.value
          return (
            <button
              key={o.value}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={active}
              disabled={o.disabled}
              onClick={() => choose(o.value)}
              className={`block w-full min-h-9 px-3 rounded-xl text-left text-xs whitespace-nowrap cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-accent disabled:opacity-50 disabled:cursor-default ${
                active ? 'bg-brand text-white font-semibold' : 'text-ink hover:bg-brand-soft'
              }`}
            >
              {o.label}
            </button>
          )
        })}
      </div>
    </>
  )
}
