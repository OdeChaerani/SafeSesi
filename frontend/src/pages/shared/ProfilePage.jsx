import { useCallback, useEffect, useRef, useState } from 'react'
import ChangePasswordForm from '../../components/auth/ChangePasswordForm'
import UserAvatar from '../../components/ui/UserAvatar'
import Badge from '../../components/ui/Badge'
import Button from '../../components/ui/Button'
import Collapse from '../../components/ui/Collapse'
import Panel from '../../components/ui/Panel'
import PageHeader from '../../components/ui/PageHeader'
import ThemeToggle from '../../components/layout/ThemeToggle'
import TextSizeOptions from '../../components/ui/TextSizeOptions'
import { formatDate, formatNip } from '../../utils/format'
import { useToasts } from '../../hooks/useToasts'
import { getMe, getRoleLabel, requestPasswordReset } from '../../services/auth'

const cardClass = 'bg-white p-4 rounded-2xl shadow-xs border border-slate-200'
const ROLE_ICONS = { student: 'school', lecturer: 'psychology', admin: 'admin_panel_settings' }

function ProfileSection({ title, icon, children, ...props }) {
  return (
    <Panel as="section" round="2xl" className="overflow-hidden p-4 sm:p-5" {...props}>
      <div className="-mx-4 -mt-4 mb-4 flex items-center gap-2.5 bg-brand-line px-4 py-3 sm:-mx-5 sm:-mt-5 sm:px-5">
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white text-brand" aria-hidden="true">
          <span className="material-symbols-outlined !text-[18px]">{icon}</span>
        </span>
        <h2 className="text-base font-semibold text-ink">{title}</h2>
      </div>
      {children}
    </Panel>
  )
}

/** Identitas tambahan sesuai peran pengguna. */
function identityRows(me) {
  if (me.role === 'student') {
    return [['NPM', me.npm], ['Asal institusi', me.asal_institusi]]
  }
  return me.role === 'lecturer' ? [['NIP', me.nip]] : []
}

function Skeleton() {
  return (
    <div role="status" className="flex flex-col gap-3">
      <span className="sr-only">Memuat profil</span>
      <Panel round="2xl" className="flex items-center gap-3 p-4 sm:p-5">
        <span className="ss-skeleton w-12 h-12 shrink-0 rounded-full" />
        <span className="flex-1 space-y-2">
          <span className="ss-skeleton block h-4 w-48 max-w-full rounded" />
          <span className="ss-skeleton block h-3 w-64 max-w-full rounded" />
        </span>
      </Panel>
      <div className="flex flex-col gap-3">
        {[0, 1].map((card) => (
          <Panel key={card} round="2xl" className="p-4 sm:p-5 space-y-3">
            <span className="ss-skeleton block h-4 w-24 rounded" />
            <span className="ss-skeleton block h-3 w-3/4 rounded" />
            <span className="ss-skeleton block h-3 w-1/2 rounded" />
          </Panel>
        ))}
      </div>
    </div>
  )
}

function AccountSection({ me }) {
  const rows = [
    ['Nama lengkap', me.name],
    ['Email', me.email],
    ['Peran', getRoleLabel(me.role)],
    ['Status akun', me.status === 'active' ? 'Aktif' : me.status],
    ...identityRows(me), ...[
    ['Akun diaktifkan', me.activated_at],
  ].filter(([, value]) => value).map(([label, value]) => [label, formatDate(value)])]

  return (
    <Panel as="section" round="2xl" data-tour="profil-data" className="overflow-hidden p-4 sm:p-5">
      <div className="-mx-4 -mt-4 flex items-center gap-4 bg-brand-line p-4 sm:-mx-5 sm:-mt-5 sm:p-5">
        <UserAvatar user={me} className="h-16 w-16 shrink-0 text-xl sm:h-20 sm:w-20 sm:text-2xl" />
        <div className="min-w-0">
          <h2 className="text-lg font-bold font-display text-ink break-words">{me.name}</h2>
          <div className="mt-1.5 flex flex-wrap gap-2">
            <Badge variant="neutral" icon={ROLE_ICONS[me.role]} className="!bg-brand-soft !text-brand">
              {getRoleLabel(me.role)}
            </Badge>
            <Badge variant="success" icon="check_circle">
              {me.status === 'active' ? 'Aktif' : me.status}
            </Badge>
          </div>
        </div>
      </div>
      {rows.length > 0 && (
        <dl className="pt-4">
          {rows.map(([label, value]) => (
            <div key={label} className="flex flex-col gap-1 border-t first:border-t-0 border-slate-200 py-2.5 first:pt-0 last:pb-0 sm:flex-row sm:items-start sm:gap-6">
              <dt className="sm:w-44 shrink-0 text-sm text-slate-600">{label}</dt>
              <dd className="flex-1 min-w-0 flex items-start gap-1">
                <span className="text-sm font-medium text-ink break-words min-w-0">{(label === 'NIP' ? formatNip(value) : value) || '—'}</span>
              </dd>
            </div>
          ))}
        </dl>
      )}
      <div className="mt-4 flex items-start gap-2 rounded-xl bg-amber-50 p-3 text-amber-800">
        <span className="material-symbols-outlined !text-[20px] shrink-0" aria-hidden="true">info</span>
        <p className="text-xs leading-relaxed">Jika ada kesalahan atau perubahan pada data {me.role === 'student' ? 'mahasiswa' : 'akun'}, seperti nama, email, atau identitas, silakan hubungi admin untuk memperbarui data.</p>
      </div>
    </Panel>
  )
}

function AppearanceSection() {
  const [isOpen, setIsOpen] = useState(false)
  return (
    <ProfileSection title="Tampilan" icon="palette" data-tour="profil-tampilan">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-xs text-slate-600">Tema dan ukuran teks.</p>
        <Button variant="secondary" size="sm" iconRight={isOpen ? 'expand_less' : 'expand_more'} onClick={() => setIsOpen((open) => !open)} aria-expanded={isOpen} aria-controls="appearance-panel" className="min-h-10">
          {isOpen ? 'Tutup' : 'Ubah'}
        </Button>
      </div>
      <Collapse open={isOpen} id="appearance-panel">
        <div className="space-y-4 pt-4">
          <div>
            <h3 className="text-sm font-semibold text-ink">Tema</h3>
            <p className="mt-1 mb-3 text-xs text-slate-600">Pilih tampilan yang nyaman untukmu.</p>
            <ThemeToggle inline />
          </div>
          <div className="border-t border-slate-200 pt-4">
            <h3 className="text-sm font-semibold text-ink">Ukuran teks</h3>
            <p className="mt-1 mb-3 text-xs text-slate-600">Pilih ukuran teks dasar. Judul dan teks lainnya akan menyesuaikan.</p>
            <TextSizeOptions withReset />
          </div>
        </div>
      </Collapse>
    </ProfileSection>
  )
}

function ForgotCurrentPassword({ email }) {
  const [isSending, setIsSending] = useState(false)
  const [result, setResult] = useState(null) // { ok, message }

  const send = async () => {
    setIsSending(true)
    try {
      await requestPasswordReset(email)
      setResult({ ok: true, message: 'Permintaan diterima. Periksa email akun, termasuk folder spam. Bila belum masuk, hubungi admin.' })
    } catch (err) {
      setResult({ ok: false, message: err.message || 'Permintaan gagal dikirim. Silakan coba lagi.' })
    } finally {
      setIsSending(false)
    }
  }

  return (
    <div className="text-center">
      {!result?.ok && (
        <button
          type="button"
          onClick={send}
          disabled={isSending}
          className="min-h-8 text-[11px] font-semibold text-primary underline hover:text-brand-deep transition cursor-pointer disabled:opacity-60"
        >
          {isSending ? 'Mengirim tautan...' : 'Lupa kata sandi?'}
        </button>
      )}
      <p role="status" className={`text-[11px] ${result?.ok ? 'text-emerald-700' : 'text-rose-700'}`}>
        {result?.message}
      </p>
    </div>
  )
}

function SecuritySection({ resetEmail, onChanged }) {
  const [isOpen, setIsOpen] = useState(false)
  const [isBusy, setIsBusy] = useState(false)
  // Ganti key = formulir baru, jadi isian lama tidak tertinggal saat panel dibuka lagi.
  const [formKey, setFormKey] = useState(0)
  const toggleRef = useRef(null)
  const inputRef = useRef(null)

  useEffect(() => {
    if (isOpen) inputRef.current?.focus({ preventScroll: true })
  }, [isOpen])

  const toggle = () => {
    if (!isOpen) setFormKey((key) => key + 1)
    setIsOpen((open) => !open)
  }

  const handleSuccess = () => {
    setIsOpen(false)
    // Tombol masih disabled sampai render berikutnya, jadi fokus dipindahkan sesudahnya.
    requestAnimationFrame(() => toggleRef.current?.focus())
    onChanged()
  }

  return (
    <ProfileSection title="Keamanan" icon="lock" data-tour="profil-keamanan">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm font-medium text-ink">Kata sandi</p>
          <p className="mt-1 text-xs text-slate-600">Kelola kata sandi untuk masuk ke akun.</p>
        </div>
        <Button
          ref={toggleRef}
          variant="secondary"
          size="sm"
          iconRight={isOpen ? 'expand_less' : 'expand_more'}
          onClick={toggle}
          disabled={isBusy}
          aria-expanded={isOpen}
          aria-controls="password-panel"
          className="min-h-10"
        >
          {isOpen ? 'Tutup' : 'Ubah'}
        </Button>
      </div>
      <Collapse open={isOpen} id="password-panel">
        <div key={formKey} className="w-full min-w-0 pt-3">
          <ChangePasswordForm
            inputRef={inputRef}
            onBusyChange={setIsBusy}
            onSuccess={handleSuccess}
            currentExtra={resetEmail && <ForgotCurrentPassword email={resetEmail} />}
          />
        </div>
      </Collapse>
    </ProfileSection>
  )
}

function ClassesSection({ me }) {
  const title = me.role === 'lecturer' ? 'Kelas yang dikelola' : 'Kelas yang diikuti'
  return (
    <ProfileSection title={`${title} (${me.classes.length})`} icon="school" data-tour="profil-kelas">
      {me.classes.length === 0 ? (
        <p className="text-sm text-slate-600">Belum ada kelas.</p>
      ) : (
        <ul>
          {me.classes.map((kelas) => (
            <li key={kelas.id} className="flex items-start gap-3 py-3 first:pt-0 border-b last:border-b-0 last:pb-0 border-slate-200">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-brand-soft text-brand" aria-hidden="true">
                <span className="material-symbols-outlined !text-[20px]">school</span>
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-ink break-words">{kelas.name}</p>
                <p className="mt-1 text-xs text-slate-600">Tahun akademik {kelas.academic_year}</p>
                {me.role === 'student' && <p className="mt-1 text-xs text-slate-600 break-words">Dosen: {kelas.lecturers.join(', ') || '—'}</p>}
              </div>
            </li>
          ))}
        </ul>
      )}
    </ProfileSection>
  )
}

export default function ProfilePage() {
  const [me, setMe] = useState(null)
  const [error, setError] = useState('')
  const { addToast } = useToasts()

  const load = useCallback(
    () =>
      getMe()
        .then((data) => {
          setMe(data)
          setError('')
        })
        .catch((err) => setError(err.message)),
    [],
  )

  useEffect(() => {
    load()
  }, [load])

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-3">
      <PageHeader title="Profil saya">Informasi akun dan keamanan.</PageHeader>
      {error && (
        <div role="alert" className={`${cardClass} flex flex-wrap items-center justify-between gap-3`}>
          <span className="text-xs text-rose-700">{error}</span>
          <Button size="sm" variant="outline" icon="refresh" onClick={load} className="min-h-10">
            Coba lagi
          </Button>
        </div>
      )}
      {!me && !error && <Skeleton />}

      {me && (
        <div className="ss-fade-up flex flex-col gap-3">
          <div className="flex flex-col gap-3">
            <AccountSection me={me} />
            <AppearanceSection />
            <SecuritySection resetEmail={me.role === 'admin' ? null : me.email} onChanged={() => addToast('success', 'Kata sandi berhasil diganti. Perangkat lain perlu masuk kembali.')} />
          </div>

          {me.classes && <ClassesSection me={me} />}
        </div>
      )}

    </div>
  )
}
