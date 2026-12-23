import { useThemePreference } from '../../hooks/useAppearance'

const OPTIONS = [['light', 'light_mode', 'Mode terang'], ['dark', 'dark_mode', 'Mode gelap']]

/** Pil ☀/🌙. Kelas `dark` di <html> adalah sumber kebenarannya (dipasang awal oleh skrip di index.html). */
export default function ThemeToggle({ inline = false }) {
  const { theme, setTheme } = useThemePreference()

  return (
    <div role="group" aria-label="Tema tampilan" data-tour={inline ? undefined : 'topbar-tema'} className={`flex gap-1 p-1 ${inline ? 'rounded-2xl bg-brand-faint' : 'rounded-full bg-white/10'}`}>
      {OPTIONS.map(([value, icon, label]) => (
        <button
          key={value}
          type="button"
          aria-label={label}
          aria-pressed={theme === value}
          onClick={() => setTheme(value)}
          className={`flex items-center justify-center cursor-pointer transition outline-none focus-visible:ring-2 ${inline ? 'flex-1 min-h-9 gap-2 rounded-xl px-3 py-1.5 text-sm focus-visible:ring-accent' : 'h-8 w-8 rounded-full focus-visible:ring-white'} ${
            theme === value ? 'bg-accent text-ink shadow-md' : inline ? 'text-slate-600 hover:bg-brand-soft' : 'text-brand-on hover:bg-white/10'
          }`}
        >
          <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">{icon}</span>
          {inline && (value === 'light' ? 'Terang' : 'Gelap')}
        </button>
      ))}
    </div>
  )
}
