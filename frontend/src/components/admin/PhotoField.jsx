import { useEffect, useRef, useState } from 'react'
import { squarePhoto } from '../../utils/photo'
import Avatar from '../ui/Avatar'
import UserAvatar from '../ui/UserAvatar'
import Tooltip from '../ui/Tooltip'

/**
 * Pemilih foto profil. `value`: null = tidak berubah, { blob, url } = foto baru, { remove: true } = hapus foto yang ada.
 * `user` = { id, name, photo_v } akun yang sudah ada (kosong saat membuat akun baru); `name` = nama yang sedang diketik.
 */
export default function PhotoField({ user, name, value, onChange, disabled }) {
  const fileRef = useRef(null)
  const [error, setError] = useState('')
  const preview = value?.url

  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview])

  const pick = async (e) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      const blob = await squarePhoto(file)
      setError('')
      onChange({ blob, url: URL.createObjectURL(blob) })
    } catch (err) {
      setError(err.message)
    }
  }

  const hasPhoto = Boolean(preview || (user?.photo_v && !value?.remove))
  let avatar
  if (preview) avatar = <Avatar name={name || '?'} src={preview} className="w-20 h-20 text-xl" />
  else if (user && !value?.remove) avatar = <UserAvatar user={user} className="w-20 h-20 text-xl" />
  else avatar = <Avatar name={name || '?'} className="w-20 h-20 text-xl" />

  return (
    <div className="flex flex-col items-center gap-1.5">
      <input ref={fileRef} type="file" accept="image/*" onChange={pick} className="sr-only" tabIndex={-1} aria-hidden="true" />
      <Tooltip text={hasPhoto ? 'Ganti foto' : 'Pilih foto'} decorative focusable={false}><button
        type="button"
        disabled={disabled}
        onClick={() => fileRef.current.click()}
        aria-label={hasPhoto ? 'Ganti foto profil' : 'Pilih foto profil'}
        className="group relative rounded-full cursor-pointer disabled:cursor-default outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
      >
        {avatar}
        <span aria-hidden="true" className="absolute bottom-0 right-0 w-8 h-8 rounded-full bg-brand text-white ring-2 ring-white flex items-center justify-center transition group-hover:scale-110">
          <span className="material-symbols-outlined !text-[18px]">edit</span>
        </span>
      </button></Tooltip>
      {hasPhoto ? (
        <button type="button" disabled={disabled} onClick={() => onChange(user?.photo_v ? { remove: true } : null)} className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer">
          Hapus foto
        </button>
      ) : (
        <p className="text-[11px] text-slate-600">Foto profil (opsional)</p>
      )}
      {error && <p role="alert" className="text-[11px] font-semibold text-rose-700">{error}</p>}
    </div>
  )
}
