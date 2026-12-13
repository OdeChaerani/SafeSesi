import { useState } from 'react'
import { requestPasswordReset } from '../../services/auth'
import Button from '../ui/Button'
import Input from '../ui/Input'

/** Pengguna yang lupa kata sandi meminta admin menerbitkan tautan atur ulang; tidak ada email otomatis. */
export default function ForgotPasswordForm({ onBack, adminContact }) {
  const [email, setEmail] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState(false)

  const submit = async (e) => {
    e.preventDefault()
    if (!email.trim()) {
      setError('Harap masukkan alamat email.')
      return
    }
    setIsLoading(true)
    setError('')
    try {
      await requestPasswordReset(email.trim())
      setSent(true)
    } catch (err) {
      setError(err.message)
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <div className="w-full p-6 sm:p-8 flex flex-col justify-center">
      <div className="mb-6">
        <h2 className="text-xl sm:text-2xl text-ink mb-1.5 font-bold font-display">Lupa kata sandi</h2>
        <p className="text-xs sm:text-sm text-slate-500 leading-relaxed">
          Permintaan diteruskan ke admin, yang akan menyampaikan tautan untuk membuat kata sandi baru.
        </p>
      </div>

      {sent ? (
        <div role="status" className="rounded-xl bg-brand-faint border border-brand-line px-4 py-3 text-xs text-slate-700 leading-relaxed">
          <p className="font-semibold text-ink mb-1">Permintaan diterima.</p>
          <p>
            Bila email itu terdaftar, admin akan menyampaikan tautan atur ulang kata sandi lewat kontak yang biasa dipakai.
            {adminContact && <> Untuk keperluan mendesak, hubungi {adminContact}.</>}
          </p>
        </div>
      ) : (
        <form onSubmit={submit} className="space-y-4" noValidate>
          {error && (
            <div role="alert" className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-600 text-xs flex items-center gap-2">
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">error</span>
              <span>{error}</span>
            </div>
          )}
          <div>
            <label htmlFor="forgot-email" className="block text-xs font-semibold text-ink mb-1.5">Email akun</label>
            <Input
              id="forgot-email"
              type="email"
              size="md"
              autoComplete="email"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setError('') }}
              placeholder="Masukkan email"
              className="w-full"
            />
          </div>
          <Button type="submit" size="lg" loading={isLoading} iconRight="send" className="w-full">
            {isLoading ? 'Mengirim...' : 'Kirim permintaan'}
          </Button>
        </form>
      )}

      <div className="mt-5 pt-3.5 border-t border-slate-100 text-center">
        <button type="button" onClick={onBack} className="text-[11px] font-semibold text-primary underline hover:text-brand-deep transition cursor-pointer">
          Kembali ke halaman masuk
        </button>
      </div>
    </div>
  )
}
