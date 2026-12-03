import { useState, useEffect } from 'react'
import { Routes, Route, Navigate, useNavigate } from 'react-router-dom'
import DashboardLayout from './components/layout/DashboardLayout'
import DashboardPage from './pages/DashboardPage'
import CatalogPage from './pages/CatalogPage'
import BriefingPage from './pages/BriefingPage'
import SimulationPage from './pages/SimulationPage'
import HistoryPage from './pages/HistoryPage'
import LoginPage from './pages/LoginPage'
import ActivationPage from './pages/ActivationPage'
import LecturerActivityPage from './pages/LecturerActivityPage'
import LecturerClassDetailPage from './pages/LecturerClassDetailPage'
import LecturerClassesPage from './pages/LecturerClassesPage'
import LecturerScenarioFormPage from './pages/LecturerScenarioFormPage'
import LecturerScenariosPage from './pages/LecturerScenariosPage'
import LecturerPage from './pages/LecturerPage'
import StudentClassDetailPage from './pages/StudentClassDetailPage'
import StudentClassesPage from './pages/StudentClassesPage'
import AdminClassDetailPage from './pages/AdminClassDetailPage'
import AdminClassesPage from './pages/AdminClassesPage'
import AdminUsersPage from './pages/AdminUsersPage'
import EvaluationPage from './pages/EvaluationPage'
import ProfilePage from './pages/ProfilePage'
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

function App() {
  const navigate = useNavigate()
  // Muat data user tersimpan agar UI langsung tahu peran pengguna tanpa flicker
  const [user, setUser] = useState(() => getSavedUser())
  const [isInitializing, setIsInitializing] = useState(!getAccessToken())

  useEffect(() => {
    // Daftarkan listener saat refresh token kedaluwarsa di tengah jalan
    setOnAuthExpired(() => {
      saveUser(null)
      setUser(null)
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
  }, [navigate])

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
      <div className="w-full min-h-screen flex flex-col items-center justify-center bg-[#352f55] text-white">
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

      {/* 3. Protected Routes untuk Mahasiswa */}
      <Route
        path="/"
        element={
          <ProtectedRoute user={user} allowedRoles={['student']}>
            <DashboardLayout user={user} onLogout={handleLogout}>
              <DashboardPage user={user} />
            </DashboardLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/beranda"
        element={
          <ProtectedRoute user={user} allowedRoles={['student']}>
            <DashboardLayout user={user} onLogout={handleLogout}>
              <DashboardPage user={user} />
            </DashboardLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/latihan-mandiri"
        element={
          <ProtectedRoute user={user} allowedRoles={['student']}>
            <DashboardLayout user={user} onLogout={handleLogout}>
              <CatalogPage />
            </DashboardLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/latihan-mandiri/:scenarioId/briefing"
        element={
          <ProtectedRoute user={user} allowedRoles={['student']}>
            <DashboardLayout user={user} onLogout={handleLogout}>
              <BriefingPage />
            </DashboardLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/kelas-saya"
        element={
          <ProtectedRoute user={user} allowedRoles={['student']}>
            <DashboardLayout user={user} onLogout={handleLogout}>
              <StudentClassesPage />
            </DashboardLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/kelas-saya/:classId"
        element={
          <ProtectedRoute user={user} allowedRoles={['student']}>
            <DashboardLayout user={user} onLogout={handleLogout}>
              <StudentClassDetailPage />
            </DashboardLayout>
          </ProtectedRoute>
        }
      />

      <Route
        path="/riwayat"
        element={
          <ProtectedRoute user={user} allowedRoles={['student']}>
            <DashboardLayout user={user} onLogout={handleLogout}>
              <HistoryPage />
            </DashboardLayout>
          </ProtectedRoute>
        }
      />

      {/* Sesi Simulasi Real-Time (Layar Penuh) */}
      <Route
        path="/simulasi/:sessionId"
        element={
          <ProtectedRoute user={user} allowedRoles={['student']}>
            <SimulationPage user={user} />
          </ProtectedRoute>
        }
      />

      <Route
        path="/evaluasi/:sessionId"
        element={
          <ProtectedRoute user={user} allowedRoles={['student', 'lecturer']}>
            <DashboardLayout user={user} onLogout={handleLogout}>
              <EvaluationPage isLecturer={user?.role === 'lecturer'} />
            </DashboardLayout>
          </ProtectedRoute>
        }
      />

      {/* 4. Protected Routes untuk Dosen */}
      <Route
        path="/dosen"
        element={
          <ProtectedRoute user={user} allowedRoles={['lecturer']}>
            <LecturerPage user={user} onLogout={handleLogout} />
          </ProtectedRoute>
        }
      />

      {['/dosen/skenario', '/dosen/skenario/baru', '/dosen/skenario/:scenarioId'].map((path) => {
        const Page = path === '/dosen/skenario' ? LecturerScenariosPage : LecturerScenarioFormPage
        return (
          <Route
            key={path}
            path={path}
            element={
              <ProtectedRoute user={user} allowedRoles={['lecturer']}>
                <Page key={path} user={user} onLogout={handleLogout} />
              </ProtectedRoute>
            }
          />
        )
      })}

      <Route
        path="/dosen/kelas"
        element={
          <ProtectedRoute user={user} allowedRoles={['lecturer']}>
            <LecturerClassesPage user={user} onLogout={handleLogout} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dosen/kelas/:classId"
        element={
          <ProtectedRoute user={user} allowedRoles={['lecturer']}>
            <LecturerClassDetailPage user={user} onLogout={handleLogout} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/dosen/kelas/:classId/latihan/:scenarioId"
        element={
          <ProtectedRoute user={user} allowedRoles={['lecturer']}>
            <LecturerActivityPage user={user} onLogout={handleLogout} />
          </ProtectedRoute>
        }
      />

      {/* 5. Protected Routes untuk Administrator */}
      <Route path="/admin" element={<Navigate to="/admin/pengguna" replace />} />
      <Route
        path="/admin/pengguna"
        element={
          <ProtectedRoute user={user} allowedRoles={['admin']}>
            <AdminUsersPage user={user} onLogout={handleLogout} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/kelas"
        element={
          <ProtectedRoute user={user} allowedRoles={['admin']}>
            <AdminClassesPage user={user} onLogout={handleLogout} />
          </ProtectedRoute>
        }
      />
      <Route
        path="/admin/kelas/:classId"
        element={
          <ProtectedRoute user={user} allowedRoles={['admin']}>
            <AdminClassDetailPage user={user} onLogout={handleLogout} />
          </ProtectedRoute>
        }
      />

      {/* Profil: semua role yang sudah masuk */}
      <Route
        path="/profil"
        element={
          <ProtectedRoute user={user}>
            <DashboardLayout user={user} onLogout={handleLogout}>
              <ProfilePage />
            </DashboardLayout>
          </ProtectedRoute>
        }
      />

      {/* 6. Catch-all: Redirect ke home sesuai role atau ke login */}
      <Route
        path="*"
        element={
          <Navigate to={user ? getRoleHome(user.role) : '/login'} replace />
        }
      />
    </Routes>
  )
}

export default App
