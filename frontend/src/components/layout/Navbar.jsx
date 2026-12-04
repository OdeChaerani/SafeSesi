import UserMenu from './UserMenu'

export default function Navbar({
  user,
  isSidebarOpen = true,
  onToggleSidebar,
  onLogout,
}) {
  return (
    <header className="fixed top-0 left-0 right-0 h-14 z-50 flex items-center justify-between px-5 bg-brand shadow-md">
      {/* Brand & Subtitle + Sidebar Toggle */}
      <div className="flex items-center gap-3">
        {/* Hanya di HP: di layar lebar tombolnya ada di sidebar (yang di HP tersembunyi saat ciut). */}
        {onToggleSidebar && (
          <button
            type="button"
            onClick={onToggleSidebar}
            className="w-9 h-9 rounded-full bg-white/10 text-white hover:bg-white/20 md:hidden flex items-center justify-center transition cursor-pointer"
            title={isSidebarOpen ? 'Ciutkan menu' : 'Lebarkan menu'}
            aria-label={isSidebarOpen ? 'Ciutkan menu' : 'Lebarkan menu'}
            aria-expanded={isSidebarOpen}
          >
            <span className="material-symbols-outlined text-[20px]">
              {isSidebarOpen ? 'menu_open' : 'menu'}
            </span>
          </button>
        )}

        <span className="text-2xl leading-tight tracking-tight font-display flex items-center font-bold">
          <span className="text-accent">Safe</span>
          <span className="text-white">Sesi</span>
        </span>
      </div>

      {/* Action / Profile Badges */}
      <div className="flex items-center gap-3">
        {user && <UserMenu user={user} onLogout={onLogout} />}
      </div>
    </header>
  )
}
