import { useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import Navbar from './Navbar'
import Sidebar from './Sidebar'
import FeatureGuide from '../tour/FeatureGuide'

/** Kerangka halaman (navbar, menu samping). Dipakai sebagai layout route: isi halaman masuk lewat <Outlet />. */
export default function DashboardLayout({
  user,
  activeTab,
  onSelectTab,
  onLogout,
}) {
  // Awalnya ciut: rel ikon di layar lebar, tersembunyi di layar sempit.
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  // Kerangka ini tidak dipasang ulang saat pindah halaman, jadi di layar sempit menu ditutup sendiri.
  const { pathname } = useLocation()
  const [seenPath, setSeenPath] = useState(pathname)
  if (seenPath !== pathname) {
    setSeenPath(pathname)
    if (window.innerWidth < 768) setIsSidebarOpen(false)
  }

  return (
    <div className="ss-app ss-light relative min-h-screen bg-surface font-body text-body text-on-surface">
      <Navbar
        user={user}
        isSidebarOpen={isSidebarOpen}
        onToggleSidebar={() => setIsSidebarOpen((prev) => !prev)}
        onLogout={onLogout}
      />
      <Sidebar
        user={user}
        activeTab={activeTab}
        onSelectTab={onSelectTab}
        isOpen={isSidebarOpen}
        onToggle={() => setIsSidebarOpen((prev) => !prev)}
        onLogout={onLogout}
      />
      <main
        className={`relative pt-14 min-h-screen overflow-x-clip transition-all duration-300 ease-in-out ${
          isSidebarOpen ? 'w-[calc(100%-15rem)] ml-60' : 'w-full ml-0 md:w-[calc(100%-6rem)] md:ml-24'
        }`}
      >
        <div className="flex flex-col w-full">
          <div className="max-w-[1400px] mx-auto w-full p-4 md:p-6 lg:p-8 flex flex-col gap-6">
            <Outlet />
          </div>
        </div>
      </main>
      {user && <FeatureGuide userId={user.id} userRole={user.role} />}
    </div>
  )
}
