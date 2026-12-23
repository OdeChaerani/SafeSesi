import { useState } from 'react'

// Semua cukup gelap untuk teks putih (kontras AA).
const COLORS = ['#352f55', '#7b5800', '#0f766e', '#1d4ed8', '#9f1239', '#6d28d9', '#166534', '#9a3412']

/** Foto (`src`) atau, bila tidak ada atau gagal dimuat, inisial berwarna turunan nama. Hiasan: namanya harus tertulis di dekatnya. */
export default function Avatar({ name, src, className = 'w-8 h-8 text-[11px]' }) {
  const [failed, setFailed] = useState('')
  const all = name.trim().split(/\s+/)
  const words = all.filter((w) => /^\p{L}/u.test(w)) // "(DEV)" bukan bagian nama
  if (words.length === 0) words.push(...all)
  const initials = [words[0], words.length > 1 ? words.at(-1) : ''].map((w) => w.charAt(0)).join('').toUpperCase()
  const hash = [...name].reduce((sum, char) => (sum * 31 + char.codePointAt(0)) >>> 0, 0)
  if (src && failed !== src) {
    return <img src={src} alt="" onError={() => setFailed(src)} className={`rounded-full shrink-0 object-cover ${className}`} />
  }
  return (
    <span
      aria-hidden="true"
      className={`rounded-full shrink-0 flex items-center justify-center font-bold text-white ${className}`}
      style={{ backgroundColor: COLORS[hash % COLORS.length] }}
    >
      {initials}
    </span>
  )
}
