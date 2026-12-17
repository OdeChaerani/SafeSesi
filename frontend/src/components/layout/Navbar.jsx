import TopBar from './TopBar'
import UserMenu from './UserMenu'

export default function Navbar({
  user,
  isSidebarOpen = true,
  onToggleSidebar,
  onLogout,
}) {
  return (
    <TopBar
      className="fixed top-0 left-0 right-0"
      homeTo="/"
      before={
        // Hanya di HP: di layar lebar tombolnya ada di sidebar (yang di HP tersembunyi saat ciut).
        onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            className="w-9 h-9 rounded-full bg-white/10 text-white hover:bg-white/20 md:hidden flex items-center justify-center transition cursor-pointer"
            title={isSidebarOpen ? 'Ciutkan menu' : 'Lebarkan menu'}
            aria-label={isSidebarOpen ? 'Ciutkan menu' : 'Lebarkan menu'}
            aria-expanded={isSidebarOpen}
          >
            <span className="material-symbols-outlined text-[20px]">{isSidebarOpen ? 'menu_open' : 'menu'}</span>
          </button>
        )
      }
    >
      {user && <UserMenu user={user} onLogout={onLogout} />}
    </TopBar>
  )
}
