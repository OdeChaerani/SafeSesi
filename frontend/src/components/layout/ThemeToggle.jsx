import { useState } from 'react'

const OPTIONS = [['light', 'light_mode', 'Mode terang'], ['dark', 'dark_mode', 'Mode gelap']]

/** Pil ☀/🌙. Kelas `dark` di <html> adalah sumber kebenarannya (dipasang awal oleh skrip di index.html). */
export default function ThemeToggle() {
  const [theme, setTheme] = useState(() => (document.documentElement.classList.contains('dark') ? 'dark' : 'light'))
  const pick = (value) => {
    document.documentElement.classList.toggle('dark', value === 'dark')
    try {
      localStorage.setItem('safesesi-theme', value)
    } catch {
      // penyimpanan ditolak browser: pilihan hanya berlaku sampai halaman dimuat ulang
    }
    setTheme(value)
  }

  return (
    <div role="group" aria-label="Tampilan" className="flex gap-1 rounded-full bg-white/10 p-1">
      {OPTIONS.map(([value, icon, label]) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          aria-pressed={theme === value}
          title={label}
          onClick={() => pick(value)}
          className={`h-8 w-8 flex items-center justify-center rounded-full cursor-pointer transition outline-none focus-visible:ring-2 focus-visible:ring-white ${
            theme === value ? 'bg-accent text-ink shadow-md' : 'text-brand-on hover:bg-white/10'
          }`}
        >
          <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">{icon}</span>
        </button>
      ))}
    </div>
  )
}
