import { useState } from 'react'
import AdminContact from './AdminContact'
import Button from '../ui/Button'
import Input from '../ui/Input'
import PasswordInput from '../ui/PasswordInput'

const REQUEST_SUBJECT = 'Permintaan akun mahasiswa SafeSesi'
const REQUEST_BODY = `Halo Admin SafeSesi,

Mohon dibuatkan akun mahasiswa SafeSesi dengan data berikut.

Nama lengkap:
Email untuk akun:
NPM (kosongkan bila tidak berasal dari Universitas Padjadjaran):
Asal institusi:

Terima kasih.`

export default function LoginForm({ onSubmit, onForgot, adminContact, isLoading = false, error: propError = '' }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [showPassword, setShowPassword] = useState(false)
  const [localError, setLocalError] = useState('')

  const error = propError || localError

  const handleSubmit = (e) => {
    e.preventDefault()
    if (!email.trim()) {
      setLocalError('Harap masukkan alamat email.')
      return
    }
    if (!password) {
      setLocalError('Harap masukkan kata sandi.')
      return
    }
    setLocalError('')
    if (onSubmit) {
      onSubmit({ email: email.trim(), password })
    }
  }

  return (
    <div className="w-full p-6 sm:p-8 flex flex-col justify-center">
      {/* Card Header */}
      <div className="mb-6">
        <h2 className="text-xl sm:text-2xl text-ink mb-1.5 font-bold font-display">Masuk</h2>
        <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
          Gunakan akun yang sudah terdaftar.
        </p>
      </div>

      {/* Error Message */}
      {error && (
        <div className="mb-4 p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-600 text-xs flex items-center gap-2">
          <span className="material-symbols-outlined text-[16px]">error</span>
          <span>{error}</span>
        </div>
      )}

      {/* Login Form */}
      <form onSubmit={handleSubmit} className="space-y-4">
        {/* Email */}
        <div>
          <label
            htmlFor="email"
            className="block text-xs font-semibold text-ink mb-1.5"
          >
            Email
          </label>
          <div className="relative rounded-xl shadow-xs">
            <Input
              id="email"
              name="email"
              type="email"
              size="md"
              autoComplete="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value)
                if (localError) setLocalError('')
              }}
              placeholder="Masukkan email"
              required
              className="w-full"
            />
          </div>
        </div>

        {/* Password */}
        <div>
          <div className="flex items-center justify-between mb-1.5">
            <label
              htmlFor="password"
              className="text-xs font-semibold text-ink"
            >
              Kata Sandi
            </label>
          </div>
          <PasswordInput
            id="password"
            name="password"
            visible={showPassword}
            onToggle={() => setShowPassword((prev) => !prev)}
            autoComplete="current-password"
            value={password}
            onChange={(e) => {
              setPassword(e.target.value)
              if (localError) setLocalError('')
            }}
            placeholder="Masukkan kata sandi akun"
            required
          />
          <div className="text-right">
            <button
              type="button"
              onClick={onForgot}
              className="min-h-8 text-[11px] font-semibold text-primary underline hover:text-brand-deep transition cursor-pointer"
            >
              Lupa kata sandi?
            </button>
          </div>
        </div>

        <Button type="submit" size="lg" loading={isLoading} iconRight="arrow_forward" className="w-full mt-2">
          {isLoading ? 'Memproses...' : 'Masuk'}
        </Button>
      </form>

      {/* Card Footer */}
      <div className="mt-5 pt-3.5 border-t border-slate-100 text-center">
        <p className="text-[11px] text-slate-500 leading-relaxed">
          Akun dibuatkan oleh Pengelola / Admin.
          {adminContact && <> Hubungi <AdminContact value={adminContact} subject={REQUEST_SUBJECT} body={REQUEST_BODY} />.</>}
        </p>
      </div>
    </div>
  )
}
