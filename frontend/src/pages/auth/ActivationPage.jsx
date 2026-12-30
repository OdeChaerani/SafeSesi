import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AuthLanding from '../../components/auth/AuthLanding'
import Button from '../../components/ui/Button'
import PasswordInput from '../../components/ui/PasswordInput'
import Input from '../../components/ui/Input'
import { activate, logout } from '../../services/auth'
import { markJustActivated } from '../../components/tour/featureTourSteps'

// Halaman yang sama dipakai untuk aktivasi akun baru dan atur ulang kata sandi (endpoint backend-nya sama).
const COPY = {
  activate: {
    title: 'Aktivasi Akun',
    subtitle: 'Buat kata sandi baru untuk mengaktifkan akun.',
    invalidLink: 'Tautan aktivasi tidak valid atau tidak memuat token aktivasi.',
    failed: 'Aktivasi akun gagal. Tautan mungkin telah kedaluwarsa atau sudah digunakan.',
    successTitle: 'Akun Berhasil Diaktifkan!',
    successBody: 'Kata sandi telah disimpan. Silakan masuk ke aplikasi menggunakan email dan kata sandi baru.',
    submit: 'Aktifkan Akun',
    loading: 'Mengaktifkan Akun...',
  },
  reset: {
    title: 'Atur Ulang Kata Sandi',
    subtitle: 'Buat kata sandi baru untuk akun ini.',
    invalidLink: 'Tautan atur ulang tidak valid atau tidak memuat token.',
    failed: 'Kata sandi gagal diatur ulang. Tautan mungkin telah kedaluwarsa atau sudah digunakan.',
    successTitle: 'Kata Sandi Berhasil Diatur Ulang!',
    successBody: 'Silakan masuk ke aplikasi menggunakan email dan kata sandi baru.',
    submit: 'Simpan Kata Sandi',
    loading: 'Menyimpan...',
  },
}

export default function ActivationPage({ mode = 'activate' }) {
  const copy = COPY[mode]
  const navigate = useNavigate()
  // Token dibaca dari hash URL (#token=...) agar tidak ikut terkirim ke server atau tercatat di log.
  const [token] = useState(() => new URLSearchParams(window.location.hash.replace(/^#/, '')).get('token') || '')
  const [password, setPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState(() => (token ? '' : copy.invalidLink))
  const [isSuccess, setIsSuccess] = useState(false)

  const goToLogin = async () => {
    if (mode !== 'reset' || !isSuccess) return navigate('/login')
    // Sesi di perangkat ini sudah dicabut server; muat ulang agar aplikasi tidak menganggapnya masih masuk.
    await logout()
    window.location.assign('/login')
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    if (!token) {
      setError('Token aktivasi tidak ditemukan pada tautan.')
      return
    }
    if (password.length < 8) {
      setError('Kata sandi harus terdiri dari minimal 8 karakter.')
      return
    }
    if (password !== confirmPassword) {
      setError('Konfirmasi kata sandi tidak cocok.')
      return
    }

    setIsLoading(true)
    setError('')
    try {
      await activate(token, password)
      if (mode === 'activate') markJustActivated()
      setIsSuccess(true)
    } catch (err) {
      setError(err.message || copy.failed)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AuthLanding>
      <div className="w-full p-6 sm:p-8 flex flex-col justify-center">
        {/* Card Header */}
        <div className="mb-6">
          <h2 className="text-xl sm:text-2xl text-ink mb-1.5 font-bold font-display">{copy.title}</h2>
          <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">{copy.subtitle}</p>
        </div>

        {/* Error Message */}
        {error && (
          <div role="alert" className="mb-4 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-600 text-xs flex items-center gap-2">
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">error</span>
            <span>{error}</span>
          </div>
        )}

        {isSuccess ? (
          <div className="space-y-4">
            <div role="status" className="rounded-xl bg-brand-faint border border-brand-line px-4 py-3 text-xs text-slate-700 leading-relaxed">
              <p className="font-semibold text-ink mb-1">{copy.successTitle}</p>
              <p>{copy.successBody}</p>
            </div>
            <Button size="lg" iconRight="arrow_forward" className="w-full" onClick={goToLogin}>
              Menuju Halaman Masuk
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="new-password" className="block text-xs font-semibold text-ink mb-1.5">
                Kata Sandi Baru
              </label>
              <PasswordInput
                id="new-password"
                name="password"
                visible={showPassword}
                onToggle={() => setShowPassword((prev) => !prev)}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="Minimal 8 karakter"
                required
                minLength={8}
              />
            </div>

            <div>
              <label htmlFor="confirm-password" className="block text-xs font-semibold text-ink mb-1.5">
                Ulangi Kata Sandi Baru
              </label>
              <Input
                id="confirm-password"
                name="confirmPassword"
                type={showPassword ? 'text' : 'password'}
                size="md"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="Ketik ulang kata sandi baru"
                required
                minLength={8}
                className="w-full"
              />
            </div>

            <p className="text-[11px] text-slate-500">
              Kata sandi minimal 8 karakter, disarankan kombinasi huruf dan angka.
            </p>

            <Button type="submit" size="lg" loading={isLoading} disabled={!token} iconRight="check" className="w-full">
              {isLoading ? copy.loading : copy.submit}
            </Button>
          </form>
        )}

        {/* Card Footer */}
        <div className="mt-5 pt-3.5 border-t border-slate-100 text-center">
          <button type="button" onClick={goToLogin} className="text-[11px] font-semibold text-primary underline hover:text-brand-deep transition cursor-pointer">
            Kembali ke halaman masuk
          </button>
        </div>
      </div>
    </AuthLanding>
  )
}
