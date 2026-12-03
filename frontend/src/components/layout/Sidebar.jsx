import { useLocation, useNavigate } from 'react-router-dom'
import { getRoleLabel } from '../../services/auth'

const STUDENT_NAV_ITEMS = [
  { id: 'beranda', label: 'Beranda', icon: 'home', path: '/beranda' },
  {
    id: 'latihan-mandiri',
    label: 'Latihan Mandiri',
    icon: 'psychology',
    path: '/latihan-mandiri',
  },
  { id: 'kelas-saya', label: 'Kelas', icon: 'school', path: '/kelas-saya' },
  { id: 'riwayat', label: 'Riwayat', icon: 'history', path: '/riwayat' },
]

const LECTURER_NAV_ITEMS = [
  { id: 'dosen', label: 'Beranda', icon: 'home', path: '/dosen' },
  { id: 'dosen-kelas', label: 'Kelas', icon: 'school', path: '/dosen/kelas' },
  { id: 'dosen-skenario', label: 'Skenario', icon: 'description', path: '/dosen/skenario' },
]

const ADMIN_NAV_ITEMS = [
  { id: 'pengguna', label: 'Pengguna', icon: 'group', path: '/admin/pengguna' },
  { id: 'kelas', label: 'Kelas', icon: 'school', path: '/admin/kelas' },
]

export default function Sidebar({
  isOpen = true,
  user,
  onLogout,
}) {
  const location = useLocation()
  const navigate = useNavigate()

  let navItems = STUDENT_NAV_ITEMS
  if (user?.role === 'lecturer') {
    navItems = LECTURER_NAV_ITEMS
  } else if (user?.role === 'admin') {
    navItems = ADMIN_NAV_ITEMS
  }

  const roleLabel = getRoleLabel(user?.role)

  return (
    <aside
      className={`fixed left-0 top-14 bottom-0 w-60 bg-surface-container-low shadow-xs z-40 flex flex-col justify-between p-3 border-r border-[#d3daea] transition-transform duration-300 ease-in-out ${
        isOpen ? 'translate-x-0' : '-translate-x-full'
      }`}
    >
      {/* Navigation Links */}
      <div className="flex flex-col gap-2">
        <nav className="flex flex-col gap-1">
          {navItems.map((item) => {
            const isActive =
              item.path === '/beranda'
                ? location.pathname === '/' || location.pathname === '/beranda'
                : item.path === '/dosen'
                  ? location.pathname === '/dosen'
                  : location.pathname.startsWith(item.path)

            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.path)}
                aria-current={isActive ? 'page' : undefined}
                className={`flex items-center gap-2.5 px-3 py-2 rounded-lg transition-all text-left text-xs md:text-sm cursor-pointer ${
                  isActive
                    ? 'font-semibold text-white bg-[#352f55] shadow-xs'
                    : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span
                  className={`material-symbols-outlined text-[18px] ${
                    isActive ? 'text-white' : 'text-slate-500'
                  }`}
                >
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            )
          })}
        </nav>
      </div>

      {/* User Info Card (Bottom) */}
      <div className="flex items-center justify-between p-2 rounded-xl bg-white shadow-xs border border-slate-100">
        <div className="flex items-center gap-2 min-w-0">
          <div className="w-7 h-7 rounded-full bg-[#352f55] flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-white text-[16px]">
              person
            </span>
          </div>
          <div className="flex flex-col min-w-0">
            <span className="text-xs font-semibold text-slate-800 truncate">
              {user?.name || 'Pengguna SafeSesi'}
            </span>
            <span className="text-[10px] text-slate-500 truncate">
              {roleLabel}
            </span>
          </div>
        </div>

        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            title="Keluar Akun"
            className="w-7 h-7 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 flex items-center justify-center transition cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[16px]">logout</span>
          </button>
        )}
      </div>
    </aside>
  )
}
