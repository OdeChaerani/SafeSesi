import Input from './Input'

/** Kotak kata sandi dengan tombol tampil/sembunyikan. Status `visible` dipegang pemanggil agar beberapa kotak bisa berbagi satu tombol. */
export default function PasswordInput({ visible, onToggle, toggleLabel = 'kata sandi', wrapperClassName = '', className = '', ...props }) {
  return (
    <div className={`relative rounded-xl shadow-xs ${wrapperClassName}`}>
      <Input type={visible ? 'text' : 'password'} size="md" className={`w-full !pr-10 ${className}`} {...props} />
      <button
        type="button"
        onClick={onToggle}
        aria-label={`${visible ? 'Sembunyikan' : 'Tampilkan'} ${toggleLabel}`}
        className="absolute inset-y-0 right-0 w-10 rounded-full flex items-center justify-center text-slate-600 hover:text-ink focus-visible:ring-2 focus-visible:ring-brand outline-none cursor-pointer transition"
      >
        <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
          {visible ? 'visibility_off' : 'visibility'}
        </span>
      </button>
    </div>
  )
}
