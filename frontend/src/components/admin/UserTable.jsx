import { getRoleLabel } from '../../services/auth'
import { formatNip } from '../../utils/format'
import UserAvatar from '../ui/UserAvatar'
import Badge from '../ui/Badge'
import Table from '../ui/Table'
import RowMenu from './RowMenu'

const STATUS = {
  aktif: { label: 'Aktif', variant: 'success', icon: 'check_circle' },
  menunggu: { label: 'Menunggu', variant: 'warning', icon: 'schedule' },
  kedaluwarsa: { label: 'Kedaluwarsa', variant: 'danger', icon: 'error' },
  dihapus: { label: 'Dihapus', variant: 'neutral', icon: 'delete' },
}

const ROLE_ICONS = { student: 'school', lecturer: 'psychology', admin: 'admin_panel_settings' }

const COLUMNS = ['Pengguna', 'Role', 'NPM / NIP', 'Status', 'Kelas']
const SKELETON_ROWS = 12

function Truncated({ children, className = '' }) {
  return (
    <span className={`block truncate ${className}`} title={children}>
      {children}
    </span>
  )
}

function Identity({ user }) {
  if (user.role === 'lecturer') return <Truncated>{formatNip(user.nip) || '-'}</Truncated>
  if (user.role !== 'student') return <span className="text-slate-500">-</span>
  return (
    <>
      <Truncated>{user.npm || user.asal_institusi || '-'}</Truncated>
      {user.npm && user.asal_institusi && <Truncated className="text-slate-500">{user.asal_institusi}</Truncated>}
    </>
  )
}

/** rows undefined = sedang memuat pertama kali (kerangka setinggi baris asli). */
export default function UserTable({ rows, resultKey, highlightId, busyIds, actionsFor }) {
  return (
    <>
      <p className="sm:hidden px-4 pb-2 text-[11px] text-slate-600">Geser tabel ke samping untuk melihat kolom lain.</p>
      <div
        className="overflow-auto max-h-[calc(100vh-15rem)] min-h-60 rounded-2xl focus-visible:ring-2 focus-visible:ring-brand outline-none"
        tabIndex={0}
        role="region"
        aria-label="Tabel pengguna"
      >
        <Table
          caption="Daftar pengguna SafeSesi"
          headers={COLUMNS}
          actions
          sticky
          cell="px-4 !h-11"
          cols={['w-[28%]', 'w-[13%]', 'w-[24%]', 'w-[12%]', 'w-[15%]', 'w-16']}
          className="min-w-[920px] table-fixed"
          aria-busy={!rows}
        >
          {!rows ? (
              Array.from({ length: SKELETON_ROWS }, (_, index) => (
                <tr key={index} className="h-12">
                  <td className="px-3">
                    <div className="flex items-center gap-3">
                      <span className="ss-skeleton w-8 h-8 rounded-full shrink-0" />
                      <span className="flex-1 space-y-1.5">
                        <span className="ss-skeleton block h-3 w-3/4 rounded" />
                        <span className="ss-skeleton block h-2.5 w-1/2 rounded" />
                      </span>
                    </div>
                  </td>
                  {COLUMNS.slice(1).map((column) => (
                    <td key={column} className="px-3">
                      <span className="ss-skeleton block h-3 w-2/3 rounded" />
                    </td>
                  ))}
                  <td />
                </tr>
              ))
          ) : (
              rows.map((user) => {
                const status = STATUS[user.status]
                const actions = actionsFor(user)
                const classes = user.classes.join(', ')
                return (
                  <tr
                    key={`${resultKey}-${user.id}`}
                    className={`h-12 hover:bg-surface-container-low focus-within:bg-surface-container-low transition-colors ${
                      user.id === highlightId ? 'ss-flash' : 'ss-fade-in'
                    }`}
                  >
                    <td className="px-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <UserAvatar user={user} />
                        <div className="min-w-0 leading-tight">
                          <Truncated className="font-bold text-ink">{user.name}</Truncated>
                          <Truncated className="text-[11px] text-slate-600">{user.email}</Truncated>
                        </div>
                      </div>
                    </td>
                    <td className="px-3">
                      <Badge variant="neutral" icon={ROLE_ICONS[user.role]} className="!text-slate-700">
                        {getRoleLabel(user.role)}
                      </Badge>
                    </td>
                    <td className="px-3 text-slate-800">
                      <Identity user={user} />
                    </td>
                    <td className="px-3">
                      <Badge variant={status.variant} icon={status.icon}>
                        {status.label}
                      </Badge>
                    </td>
                    <td className="px-3 text-slate-800">
                      {classes ? <Truncated>{classes}</Truncated> : <span className="text-slate-500">-</span>}
                    </td>
                    <td className="pr-2 text-right">
                      {actions.length > 0 && (
                        <RowMenu label={`Aksi untuk ${user.name}`} items={actions} busy={busyIds.includes(user.id)} />
                      )}
                    </td>
                  </tr>
                )
              })
          )}
        </Table>
      </div>
    </>
  )
}
