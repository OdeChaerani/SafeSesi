import { formatDateTime } from '../../utils/format'
import { avatarThumb } from '../simulation/avatarModels'
import Avatar from './Avatar'

/**
 * Kartu satu skenario, dipakai mahasiswa dan dosen. Hanya ringkasan publik: judul, ringkasan awal,
 * identitas dasar klien. `badge`, `children`, dan `action` diisi sesuai peran. Berupa <li>.
 */
export default function ScenarioCardBase({ scenario, titleId, index, badge, late = false, dueNote, children, action }) {
  const details = [scenario.client_age && `${scenario.client_age} tahun`, scenario.client_role].filter(Boolean).join(' · ')

  return (
    <li
      className="ss-fade-up ss-lift bg-white rounded-xl p-4 shadow-xs border border-slate-100 flex flex-col gap-3"
      style={{ animationDelay: `${Math.min(index, 8) * 60}ms` }}
    >
      <div>{badge}</div>

      <div>
        <h2 id={titleId} className="text-sm font-bold text-[#1e1a34] leading-snug break-words">
          {scenario.title}
        </h2>
        {scenario.initial_summary && (
          <p className="text-xs text-slate-600 leading-relaxed line-clamp-2 mt-1">{scenario.initial_summary}</p>
        )}
      </div>

      {scenario.due_at && (
        <p className={`flex items-center gap-1 text-[11px] ${late ? 'text-rose-700 font-semibold' : 'text-slate-600'}`}>
          <span className="material-symbols-outlined text-[14px]" aria-hidden="true">{late ? 'event_busy' : 'event'}</span>
          Tenggat: {formatDateTime(scenario.due_at)}
          {dueNote ? ` · ${dueNote}` : ''}
        </p>
      )}

      {children}

      {scenario.client_name && (
        <div className="mt-auto flex items-center gap-2.5 pt-3 border-t border-slate-100">
          <Avatar name={scenario.client_name} src={avatarThumb(scenario.client_avatar_file, scenario.client_gender)} className="w-10 h-10 text-xs" />
          <div className="min-w-0">
            <p className="text-xs font-semibold text-[#1e1a34] truncate">{scenario.client_name}</p>
            <p className="text-[11px] text-slate-600 truncate" title={details}>{details}</p>
          </div>
        </div>
      )}

      {action}
    </li>
  )
}
