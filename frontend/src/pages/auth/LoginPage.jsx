import { useState } from 'react'
import AuthShell from '../../components/auth/AuthShell'
import ForgotPasswordForm from '../../components/auth/ForgotPasswordForm'
import LoginForm from '../../components/auth/LoginForm'
import Panel from '../../components/ui/Panel'
import { avatarThumb } from '../../components/simulation/avatarModels'
import { login } from '../../services/auth'

// girl2 tidak dipakai: potretnya mirip girl1.
const ADMIN_CONTACT = (import.meta.env.VITE_ADMIN_CONTACT || '').trim()
const CLIENT_AVATARS = ['girl1.glb', 'woman1.glb', 'girl3.glb', 'man1.glb']

export default function LoginPage({ onLoginSuccess }) {
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [isForgot, setIsForgot] = useState(false)

  const handleLoginSubmit = async ({ email, password }) => {
    setIsLoading(true)
    setError('')
    try {
      const data = await login(email, password)
      if (onLoginSuccess) {
        onLoginSuccess(data.user)
      }
    } catch (err) {
      setError(err.message || 'Email atau kata sandi salah.')
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AuthShell full>
      <div className="relative w-full flex-1 flex items-center px-4 pt-8 pb-24 sm:px-8 lg:px-14">
        {/* Gelombang di dasar layar (hiasan): empat warna, ungu paling dominan. */}
        <svg aria-hidden="true" viewBox="0 0 1440 220" preserveAspectRatio="none" className="absolute inset-x-0 bottom-0 w-full h-40 md:h-52 pointer-events-none">
          <path fill="#8c7ae6" fillOpacity="0.22" d="M0 90C240 20 480 20 720 80s480 90 720 10v130H0Z" />
          <path fill="#ff9fb2" fillOpacity="0.4" d="M0 130c240-60 480-50 720 0s480 45 720-40v130H0Z" />
          <path fill="#8c7ae6" fillOpacity="0.6" d="M0 145c240-60 480-40 720 0s480 40 720-30v105H0Z" />
          <path fill="#f5b51b" fillOpacity="0.7" d="M0 172c240-35 480 12 720 8s480-58 720-22v62H0Z" />
          <path fill="#5b5280" d="M0 182c240-35 480 15 720 10s480-60 720-20v48H0Z" />
        </svg>
        <div className="ss-fade-up relative w-full max-w-5xl mx-auto flex flex-col md:flex-row md:items-center md:justify-between gap-10 lg:gap-16">
          <div className="hidden md:block max-w-md">
            <div className="flex -space-x-3 mb-6" aria-hidden="true">
              {CLIENT_AVATARS.map((file) => (
                <img key={file} src={avatarThumb(file)} alt="" className="w-14 h-14 rounded-full object-cover bg-brand-soft ring-4 ring-white" />
              ))}
            </div>
            <h1 className="font-display text-3xl lg:text-4xl font-bold text-ink leading-tight">
              Ruang belajar. Percakapan bermakna.
            </h1>
            <p className="mt-3 text-sm lg:text-base text-slate-600 leading-relaxed">
              Latihan Motivational Interviewing bersama klien virtual, secara aman dan terarah.
            </p>
          </div>

          <Panel round="2xl" className="w-full max-w-md mx-auto md:mx-0 md:ml-auto">
            {isForgot ? (
              <ForgotPasswordForm onBack={() => setIsForgot(false)} adminContact={ADMIN_CONTACT} />
            ) : (
              <LoginForm onSubmit={handleLoginSubmit} onForgot={() => setIsForgot(true)} adminContact={ADMIN_CONTACT} isLoading={isLoading} error={error} />
            )}
          </Panel>
        </div>
      </div>
    </AuthShell>
  )
}
