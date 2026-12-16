import { avatarThumb } from '../simulation/avatarModels'
import Avatar from '../ui/Avatar'
import Panel from '../ui/Panel'

/** Hanya ringkasan publik skenario: identitas dasar, ringkasan awal, dan target perubahan (BRD "Sesi pertama"). */
export default function ClientProfileCard({ scenario }) {
  const facts = [
    ['cake', scenario.client_age && `${scenario.client_age} tahun`],
    ['person', scenario.client_gender],
    ['work', scenario.client_role],
  ].filter(([, text]) => text)

  return (
    <Panel as="section" round="2xl" aria-labelledby="profil-klien" className="ss-fade-up overflow-hidden">
      <div className="flex flex-wrap items-center gap-4 p-5 bg-brand-line">
        <Avatar name={scenario.client_name} src={avatarThumb(scenario.client_avatar_file, scenario.client_gender)} className="w-24 h-24 text-xl ring-4 ring-white shadow-sm" />
        <div className="min-w-0 flex-1">
          <p className="text-xs font-semibold text-slate-700">Klien virtual</p>
          <h2 id="profil-klien" className="text-xl font-bold font-display text-ink break-words">{scenario.client_name}</h2>
          <ul className="flex flex-wrap gap-2 mt-2">
            {facts.map(([icon, text]) => (
              <li key={icon} className="flex items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-xs font-semibold text-ink">
                <span className="material-symbols-outlined !text-[16px] text-brand" aria-hidden="true">{icon}</span>
                {text}
              </li>
            ))}
          </ul>
        </div>
      </div>

      <div className="flex flex-col gap-4 p-5">
        <div>
          <h3 className="text-sm font-bold font-display text-ink">Ringkasan pengantar</h3>
          <p className="mt-1.5 text-xs text-slate-700 leading-relaxed break-words">
            {scenario.initial_summary || 'Skenario ini belum memiliki ringkasan pengantar.'}
          </p>
        </div>
        {scenario.change_target && (
          <div className="flex gap-3 rounded-2xl bg-cream p-4">
            <span className="w-9 h-9 shrink-0 rounded-full bg-white text-brand flex items-center justify-center">
              <span className="material-symbols-outlined !text-[18px]" aria-hidden="true">explore</span>
            </span>
            <div className="min-w-0">
              <h3 className="text-sm font-bold font-display text-ink">Target perubahan</h3>
              <p className="mt-1 text-xs text-slate-700 leading-relaxed break-words">{scenario.change_target}</p>
              {/* BRD: konteks perubahan bukan tujuan yang sudah disepakati. */}
              <p className="mt-2 text-[11px] text-slate-700">Belum menjadi tujuan yang disepakati klien.</p>
            </div>
          </div>
        )}
      </div>
    </Panel>
  )
}
