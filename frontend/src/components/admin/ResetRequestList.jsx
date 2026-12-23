import { getRoleLabel } from '../../services/auth'
import { formatDateTime, formatNip } from '../../utils/format'
import UserAvatar from '../ui/UserAvatar'
import Button from '../ui/Button'
import Panel from '../ui/Panel'

/** Pengguna yang lupa kata sandi dan meminta tautan atur ulang. Admin menerbitkan tautan atau menolak. */
export default function ResetRequestList({ requests, busyIds, onIssue, onDismiss }) {
  if (requests.length === 0) return null
  return (
    <Panel as="section" round="2xl" aria-labelledby="reset-requests-title" data-tour="admin-pengguna-permintaan" className="ss-fade-up overflow-hidden">
      <div className="flex items-center gap-2 bg-brand-line px-4 py-2.5">
        <span className="material-symbols-outlined !text-[20px] text-brand" aria-hidden="true">lock_reset</span>
        <h2 id="reset-requests-title" className="text-sm font-bold font-display text-ink">Permintaan atur ulang kata sandi</h2>
        <span className="ml-auto rounded-full bg-rose-600 px-2 py-0.5 text-[11px] font-bold text-white">{requests.length}</span>
      </div>
      <ul className="divide-y divide-slate-100">
        {requests.map((r) => {
          const busy = busyIds.includes(r.user_id)
          return (
            <li key={r.id} className="flex flex-wrap items-center gap-3 px-4 py-3">
              <UserAvatar user={{ id: r.user_id, name: r.name, photo_v: r.photo_v }} className="w-9 h-9 text-xs" />
              <div className="min-w-0 flex-1 basis-48">
                <p className="truncate text-sm font-semibold text-ink">{r.name}</p>
                <p className="truncate text-[11px] text-slate-600">
                  {r.email} · {getRoleLabel(r.role)}{(r.npm || r.nip) && ` · ${r.npm || formatNip(r.nip)}`}
                </p>
                <p className="text-[11px] text-slate-500">Diminta {formatDateTime(r.created_at)}</p>
              </div>
              <div className="flex gap-2">
                <Button size="sm" icon="link" disabled={busy} onClick={() => onIssue(r)}>Terbitkan tautan</Button>
                <Button size="sm" variant="ghost" icon="close" disabled={busy} onClick={() => onDismiss(r)}>Tolak</Button>
              </div>
            </li>
          )
        })}
      </ul>
    </Panel>
  )
}
