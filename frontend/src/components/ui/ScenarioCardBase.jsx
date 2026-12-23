import { formatDateTime } from '../../utils/format'
import { avatarThumb } from '../../utils/avatarModels'
import Avatar from './Avatar'

/**
 * Kartu satu skenario, dipakai mahasiswa dan dosen. Hanya ringkasan publik: judul, ringkasan awal,
 * identitas dasar klien. `badge`, `children`, dan `action` diisi sesuai peran. Berupa <li>.
 */
export default function ScenarioCardBase({ scenario, titleId, index, badge, late = false, dueIcon, dueNote, children, action, menu }) {
  const details = [scenario.client_age && `${scenario.client_age} tahun`, scenario.client_role].filter(Boolean).join(' · ')

  return (
    <li
      data-tour={scenario.client_name?.startsWith('Nadia') ? 'katalog-kartu' : undefined} // sasaran pengenalan
      className="ss-fade-up ss-lift relative bg-white rounded-2xl overflow-hidden shadow-xs border border-slate-200 flex flex-col"
      style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
    >
      {menu && <div className="absolute right-2 top-2 z-10">{menu}</div>}
      {scenario.client_name && (
        <div className={`flex items-center gap-3 px-4 py-3 bg-brand-line ${menu ? 'pr-14' : ''}`}>
          <Avatar name={scenario.client_name} src={avatarThumb(scenario.client_avatar_file, scenario.client_gender)} className="w-16 h-16 text-base ring-4 ring-white shadow-sm" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-ink truncate">{scenario.client_name}</p>
            <p className="text-xs text-slate-700 truncate" title={details}>{details}</p>
          </div>
        </div>
      )}

      <div className="flex flex-1 flex-col gap-3 p-4">
        <div className={menu && !scenario.client_name ? 'pr-10' : undefined}>{badge}</div>

        <div>
          <h2 id={titleId} className="text-base font-bold font-display text-ink leading-snug break-words">
            {scenario.title}
          </h2>
          {scenario.initial_summary && (
            <p className="text-xs text-slate-600 leading-relaxed line-clamp-2 mt-1">{scenario.initial_summary}</p>
          )}
        </div>

        {scenario.due_at && (
          <p className={`flex w-fit items-center gap-1.5 rounded-full px-3 py-1 text-[11px] ${late ? 'bg-rose-50 text-rose-700 font-semibold' : 'bg-cream text-ink'}`}>
            <span className="material-symbols-outlined !text-[14px]" aria-hidden="true">{dueIcon ?? (late ? 'event_busy' : 'event')}</span>
            Tenggat: {formatDateTime(scenario.due_at)}
            {dueNote ? ` · ${dueNote}` : ''}
          </p>
        )}

        {children}

        {action && <div className="mt-auto flex flex-col gap-2 pt-1">{action}</div>}
      </div>
    </li>
  )
}
