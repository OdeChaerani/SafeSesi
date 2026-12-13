import { useLocation, useNavigate } from 'react-router-dom'
import { useResetRequests } from '../../hooks/useResetRequests'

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

const GUIDE_ITEM = { id: 'panduan-miti', label: 'Panduan MITI', icon: 'auto_stories', path: '/panduan-miti' }

function NavButton({ item, isActive, isOpen, onClick, tour, badge = 0 }) {
  return (
    <button
      type="button"
      data-tour={tour}
      onClick={onClick}
      title={isOpen ? undefined : item.label}
      aria-current={isActive ? 'page' : undefined}
      className={`group flex items-center gap-3 rounded-full text-left text-sm cursor-pointer transition outline-none focus-visible:ring-2 focus-visible:ring-brand ${
        isOpen ? 'pr-3' : 'justify-center'
      } ${isActive ? 'font-bold text-brand' : 'text-slate-600 hover:text-brand'} ${isActive && isOpen ? '!text-white bg-brand' : isOpen ? 'hover:bg-brand-soft' : ''}`}
    >
      <span aria-hidden="true" className={`relative h-12 w-12 shrink-0 flex items-center justify-center rounded-full transition ${isActive && !isOpen ? 'bg-brand text-white shadow-md' : !isOpen ? 'group-hover:bg-brand-soft' : ''}`}>
        {badge > 0 && (
          <span className="absolute top-1 right-1 min-w-4 h-4 px-1 rounded-full bg-rose-600 text-white text-[10px] font-bold leading-4 text-center ring-2 ring-white">
            {badge > 9 ? '9+' : badge}
          </span>
        )}
        {/* Ikon dibungkus: kelas ikon memaksa inline-block sehingga tidak bisa jadi flex penengah. */}
        <span className="material-symbols-outlined !text-[22px]" style={isActive ? { fontVariationSettings: "'FILL' 1" } : undefined}>
          {item.icon}
        </span>
      </span>
      {isOpen ? <span className="truncate">{item.label}</span> : <span className="sr-only">{item.label}</span>}
      {badge > 0 && <span className="sr-only">, {badge} permintaan menunggu</span>}
    </button>
  )
}

export default function Sidebar({
  isOpen = false,
  onToggle,
  user,
  onLogout,
}) {
  const location = useLocation()
  const navigate = useNavigate()
  const resetRequests = useResetRequests(user?.role === 'admin')

  let navItems = STUDENT_NAV_ITEMS
  if (user?.role === 'lecturer') {
    navItems = LECTURER_NAV_ITEMS
  } else if (user?.role === 'admin') {
    navItems = ADMIN_NAV_ITEMS
  }

  const showGuide = user?.role === 'student' || user?.role === 'lecturer'
  const isItemActive = (item) =>
    item.path === '/beranda'
      ? location.pathname === '/' || location.pathname === '/beranda'
      : item.path === '/dosen'
        ? location.pathname === '/dosen'
        : location.pathname.startsWith(item.path)

  // Ciut: rel ikon (di HP tersembunyi). Lebar: ikon beserta labelnya.
  const label = (text) => (isOpen ? <span className="truncate">{text}</span> : <span className="sr-only">{text}</span>)

  return (
    <aside
      data-tour="sidebar"
      className={`fixed left-0 top-14 bottom-0 bg-white z-40 flex flex-col justify-between gap-3 py-4 overflow-y-auto transition-all duration-300 ease-in-out ${
        isOpen ? 'w-60 px-3' : 'w-24 items-center max-md:-translate-x-full max-md:invisible'
      }`}
    >
      {/* Tombol lebar/ciut punya kotak abu sendiri, terpisah dari menu. mb-auto: menu menempel di bawahnya. */}
      <div className={`shrink-0 bg-slate-50 p-2 rounded-full ${isOpen ? 'self-start' : ''}`}>
        <button
          type="button"
          onClick={onToggle}
          aria-label={isOpen ? 'Ciutkan menu' : 'Lebarkan menu'}
          aria-expanded={isOpen}
          title={isOpen ? 'Ciutkan menu' : 'Lebarkan menu'}
          className="h-12 w-12 flex items-center justify-center rounded-full text-brand cursor-pointer transition hover:bg-brand-soft outline-none focus-visible:ring-2 focus-visible:ring-brand"
        >
          <span className="material-symbols-outlined !text-[22px]" aria-hidden="true">{isOpen ? 'menu_open' : 'menu'}</span>
        </button>
      </div>

      <div className={`mb-auto flex flex-col gap-2.5 ${isOpen ? 'w-full' : 'items-center'}`}>
        <nav aria-label="Menu utama" className={`flex flex-col gap-1 bg-slate-50 p-2 ${isOpen ? 'rounded-3xl' : 'w-16 rounded-full'}`}>
          {navItems.map((item) => (
            <NavButton
              key={item.id}
              item={item}
              tour={`nav-${item.id}`} // sasaran Panduan Fitur
              isActive={isItemActive(item)}
              isOpen={isOpen}
              badge={item.id === 'pengguna' ? resetRequests.total : 0}
              onClick={() => navigate(item.path)}
            />
          ))}
        </nav>

        {showGuide && (
          <nav aria-label="Menu panduan" data-tour="nav-panduan-miti" className={`flex flex-col gap-1 bg-slate-50 p-2 ${isOpen ? 'rounded-3xl' : 'w-16 rounded-full'}`}>
            <NavButton
              item={GUIDE_ITEM}
              isActive={isItemActive(GUIDE_ITEM)}
              isOpen={isOpen}
              onClick={() => navigate(GUIDE_ITEM.path)}
            />
          </nav>
        )}
      </div>

      {onLogout && (
        <button
          type="button"
          onClick={onLogout}
          title={isOpen ? undefined : 'Keluar akun'}
          className={`h-12 shrink-0 rounded-full bg-rose-50 text-sm font-semibold text-rose-600 hover:bg-rose-100 flex items-center justify-center gap-3 transition cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-rose-500 ${
            isOpen ? 'w-full' : 'w-12'
          }`}
        >
          <span className="material-symbols-outlined !text-[20px]" aria-hidden="true">logout</span>
          {label('Keluar akun')}
        </button>
      )}
    </aside>
  )
}
