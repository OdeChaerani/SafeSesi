import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import AuthShell from '../../components/auth/AuthShell'
import Button from '../../components/ui/Button'
import Panel from '../../components/ui/Panel'
import { controlClass } from '../../components/ui/controlClass'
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
    subtitle: 'Buat kata sandi baru untuk akun ini. Semua perangkat yang sedang masuk akan keluar.',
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
    <AuthShell>
      <Panel round="2xl" className="ss-fade-up w-full max-w-md overflow-hidden">
        <div className="bg-brand-line px-6 py-5 text-center">
          <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-white text-brand mb-2">
            <span className="material-symbols-outlined text-[28px]" aria-hidden="true">verified_user</span>
          </div>
          <h1 className="text-xl text-ink font-bold font-display">{copy.title}</h1>
          <p className="text-xs text-slate-700 leading-relaxed mt-1">{copy.subtitle}</p>
        </div>
        <div className="p-6">

        {/* Error Message */}
        {error && (
          <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-600 text-xs flex items-start gap-2">
            <span className="material-symbols-outlined text-[18px] shrink-0 mt-0.5">
              error
            </span>
            <span className="leading-relaxed">{error}</span>
          </div>
        )}

        {isSuccess ? (
          /* Success Card */
          <div className="text-center py-4 space-y-4">
            <div className="inline-flex items-center justify-center w-14 h-14 rounded-full bg-emerald-50 text-emerald-600 border border-emerald-200">
              <span className="material-symbols-outlined text-[32px]">
                check_circle
              </span>
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-800 mb-1">
                {copy.successTitle}
              </h3>
              <p className="text-xs text-slate-500 leading-relaxed">
                {copy.successBody}
              </p>
            </div>
            <Button size="lg" iconRight="arrow_forward" className="w-full" onClick={goToLogin}>
              Menuju Halaman Masuk
            </Button>
          </div>
        ) : (
          /* Activation Form */
          <form onSubmit={handleSubmit} className="space-y-4">
            {/* New Password */}
            <div>
              <label
                htmlFor="new-password"
                className="block text-xs font-semibold text-ink mb-1.5"
              >
                Kata Sandi Baru
              </label>
              <div className="relative rounded-xl shadow-xs">
                <input
                  id="new-password"
                  name="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimal 8 karakter"
                  required
                  minLength={8}
                  className={controlClass('md', 'w-full !pr-10')}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Sembunyikan kata sandi' : 'Tampilkan kata sandi'}
                  className="absolute inset-y-0 right-0 pr-3 flex items-center text-slate-400 hover:text-slate-600 transition cursor-pointer"
                >
                  <span className="material-symbols-outlined text-[18px]">
                    {showPassword ? 'visibility_off' : 'visibility'}
                  </span>
                </button>
              </div>
            </div>

            {/* Confirm Password */}
            <div>
              <label
                htmlFor="confirm-password"
                className="block text-xs font-semibold text-ink mb-1.5"
              >
                Ulangi Kata Sandi Baru
              </label>
              <div className="relative rounded-xl shadow-xs">
                <input
                  id="confirm-password"
                  name="confirmPassword"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Ketik ulang kata sandi baru"
                  required
                  minLength={8}
                  className={controlClass('md', 'w-full')}
                />
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              * Kata sandi minimal 8 karakter, disarankan kombinasi huruf dan angka.
            </p>

            <Button type="submit" size="lg" loading={isLoading} disabled={!token} iconRight="check" className="w-full mt-2">
              {isLoading ? copy.loading : copy.submit}
            </Button>
          </form>
        )}

        {/* Footer */}
        <div className="mt-5 pt-3.5 border-t border-slate-100 text-center">
          <button
            type="button"
            onClick={goToLogin}
            className="text-xs text-brand hover:underline font-semibold"
          >
            Kembali ke Halaman Masuk
          </button>
        </div>
        </div>
      </Panel>
    </AuthShell>
  )
}
