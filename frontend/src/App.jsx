import { useState, useEffect } from 'react'
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom'
import DashboardLayout from './components/layout/DashboardLayout'
import DashboardPage from './pages/student/DashboardPage'
import CatalogPage from './pages/student/CatalogPage'
import BriefingPage from './pages/student/BriefingPage'
import SimulationPage from './pages/student/SimulationPage'
import HistoryPage from './pages/student/HistoryPage'
import LoginPage from './pages/auth/LoginPage'
import ActivationPage from './pages/auth/ActivationPage'
import LecturerActivityPage from './pages/lecturer/LecturerActivityPage'
import LecturerClassDetailPage from './pages/lecturer/LecturerClassDetailPage'
import LecturerClassesPage from './pages/lecturer/LecturerClassesPage'
import LecturerScenarioFormPage from './pages/lecturer/LecturerScenarioFormPage'
import LecturerScenariosPage from './pages/lecturer/LecturerScenariosPage'
import LecturerPage from './pages/lecturer/LecturerPage'
import StudentClassDetailPage from './pages/student/StudentClassDetailPage'
import StudentClassesPage from './pages/student/StudentClassesPage'
import AdminClassDetailPage from './pages/admin/AdminClassDetailPage'
import AdminClassesPage from './pages/admin/AdminClassesPage'
import AdminUsersPage from './pages/admin/AdminUsersPage'
import EvaluationPage from './pages/shared/EvaluationPage'
import MitiGuidePage from './pages/shared/MitiGuidePage'
import ProfilePage from './pages/shared/ProfilePage'
import ConfirmProvider from './components/ui/ConfirmProvider'
import ToastProvider from './components/ui/ToastProvider'
import { useToasts } from './hooks/useToasts'
import { getSavedUser, logout, restoreSession, saveUser } from './services/auth'
import { getAccessToken, setOnAuthExpired } from './services/api'

function getRoleHome(role) {
  switch (role) {
    case 'lecturer':
      return '/dosen'
    case 'admin':
      return '/admin/pengguna'
    case 'student':
    default:
      return '/beranda'
  }
}

function ProtectedRoute({ user, allowedRoles, children }) {
  if (!user) {
    return <Navigate to="/login" replace />
  }
  if (allowedRoles && !allowedRoles.includes(user.role)) {
    return <Navigate to={getRoleHome(user.role)} replace />
  }
  return children
}

function AppRoutes() {
  const navigate = useNavigate()
  const { addToast } = useToasts()
  // Muat data user tersimpan agar UI langsung tahu peran pengguna tanpa flicker
  const [user, setUser] = useState(() => getSavedUser())
  const [isInitializing, setIsInitializing] = useState(!getAccessToken())

  useEffect(() => {
    // Daftarkan listener saat refresh token kedaluwarsa di tengah jalan
    setOnAuthExpired(() => {
      // Pengunjung yang belum pernah masuk (tanpa data tersimpan) tidak punya sesi yang bisa "berakhir".
      const hadSession = Boolean(getSavedUser())
      saveUser(null)
      setUser(null)
      // Halaman tautan sekali pakai memang dibuka tanpa login; pindah ke /login akan menghilangkan tokennya.
      if (['/aktivasi', '/reset-password'].some((path) => window.location.pathname.startsWith(path))) return
      if (hadSession) addToast('error', 'Sesi masuk telah berakhir. Silakan masuk lagi.')
      navigate('/login', { replace: true })
    })

    // Hanya pulihkan sesi jika access token belum ada di memori (mis. saat pertama buka / reload F5)
    if (!getAccessToken()) {
      restoreSession()
        .then((userData) => {
          if (userData) {
            setUser(userData)
          } else {
            // Sesi kedaluwarsa atau tidak valid di backend
            saveUser(null)
            setUser(null)
          }
        })
        .catch(() => {
          // Refresh gagal bukan karena token ditolak (mis. 429): biarkan user tersimpan, coba lagi saat request berikutnya.
        })
        .finally(() => {
          setIsInitializing(false)
        })
    }
  }, [navigate, addToast])

  useEffect(() => {
    const lost = () => addToast('warning', 'Koneksi internet terputus. Perubahan belum bisa disimpan sampai tersambung lagi.')
    const back = () => addToast('success', 'Koneksi internet tersambung kembali.')
    window.addEventListener('offline', lost)
    window.addEventListener('online', back)
    return () => {
      window.removeEventListener('offline', lost)
      window.removeEventListener('online', back)
    }
  }, [addToast])

  const handleLoginSuccess = (userData) => {
    saveUser(userData)
    setUser(userData)
    navigate(getRoleHome(userData?.role), { replace: true })
  }

  const handleLogout = async () => {
    await logout()
    saveUser(null)
    setUser(null)
    navigate('/login', { replace: true })
  }

  if (isInitializing) {
    return (
      <div className="w-full min-h-screen flex flex-col items-center justify-center bg-brand text-white">
        <div className="flex flex-col items-center gap-3">
          <div className="w-10 h-10 border-3 border-amber-400 border-t-transparent rounded-full animate-spin" />
          <span className="text-sm font-medium tracking-wide text-slate-200">
            Memuat SafeSesi...
          </span>
        </div>
      </div>
    )
  }

  const isAuthenticated = Boolean(user)
  const only = (roles, element) => (
    <ProtectedRoute user={user} allowedRoles={roles}>
      {element}
    </ProtectedRoute>
  )

  return (
    <Routes>
      {/* 1. Public Route: Login */}
      <Route
        path="/login"
        element={
          isAuthenticated ? (
            <Navigate to={getRoleHome(user.role)} replace />
          ) : (
            <LoginPage onLoginSuccess={handleLoginSuccess} />
          )
        }
      />

      {/* 2. Public Route: Aktivasi Akun (membaca token dari hash URL) */}
      <Route
        path="/aktivasi"
        element={
          isAuthenticated ? (
            <Navigate to={getRoleHome(user.role)} replace />
          ) : (
            <ActivationPage />
          )
        }
      />
      <Route
        path="/reset-password"
        element={
          isAuthenticated ? (
            <Navigate to={getRoleHome(user.role)} replace />
          ) : (
            <ActivationPage mode="reset" />
          )
        }
      />

      {/* 3. Sesi simulasi real-time (layar penuh, tanpa kerangka dasbor) */}
      <Route path="/simulasi/:sessionId" element={only(['student'], <SimulationPage user={user} />)} />

      {/* 4. Halaman berkerangka dasbor: navbar dan menu samping dipasang sekali di sini */}
      <Route element={only(undefined, <DashboardLayout user={user} onLogout={handleLogout} />)}>
        {/* Mahasiswa */}
        <Route path="/" element={only(['student'], <DashboardPage user={user} />)} />
        <Route path="/beranda" element={only(['student'], <DashboardPage user={user} />)} />
        <Route path="/latihan-mandiri" element={only(['student'], <CatalogPage />)} />
        <Route path="/latihan-mandiri/:scenarioId/briefing" element={only(['student'], <BriefingPage />)} />
        <Route path="/kelas-saya" element={only(['student'], <StudentClassesPage />)} />
        <Route path="/kelas-saya/:classId" element={only(['student'], <StudentClassDetailPage />)} />
        <Route path="/riwayat" element={only(['student'], <HistoryPage />)} />
        <Route path="/evaluasi/:sessionId" element={only(['student', 'lecturer'], <EvaluationPage isLecturer={user?.role === 'lecturer'} />)} />

        {/* Dosen. key: form dimuat ulang saat berpindah antara "baru" dan "ubah" */}
        <Route path="/dosen" element={only(['lecturer'], <LecturerPage user={user} />)} />
        <Route path="/dosen/skenario" element={only(['lecturer'], <LecturerScenariosPage />)} />
        <Route path="/dosen/skenario/baru" element={only(['lecturer'], <LecturerScenarioFormPage key="baru" />)} />
        <Route path="/dosen/skenario/:scenarioId" element={only(['lecturer'], <LecturerScenarioFormPage key="ubah" />)} />
        <Route path="/dosen/kelas" element={only(['lecturer'], <LecturerClassesPage />)} />
        <Route path="/dosen/kelas/:classId" element={only(['lecturer'], <LecturerClassDetailPage />)} />
        <Route path="/dosen/kelas/:classId/latihan/:scenarioId" element={only(['lecturer'], <LecturerActivityPage />)} />

        {/* Administrator */}
        <Route path="/admin/pengguna" element={only(['admin'], <AdminUsersPage user={user} />)} />
        <Route path="/admin/kelas" element={only(['admin'], <AdminClassesPage />)} />
        <Route path="/admin/kelas/:classId" element={only(['admin'], <AdminClassDetailPage />)} />

        {/* Panduan MITI & Profil */}
        <Route path="/panduan-miti" element={only(['student', 'lecturer'], <MitiGuidePage isLecturer={user?.role === 'lecturer'} />)} />
        <Route path="/profil" element={<ProfilePage />} />
      </Route>

      <Route path="/admin" element={<Navigate to="/admin/pengguna" replace />} />

      {/* 5. Catch-all: Redirect ke home sesuai role atau ke login */}
      <Route
        path="*"
        element={
          <Navigate to={user ? getRoleHome(user.role) : '/login'} replace />
        }
      />
    </Routes>
  )
}

function App() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <AppRoutes />
      </ConfirmProvider>
    </ToastProvider>
  )
}

export default App
