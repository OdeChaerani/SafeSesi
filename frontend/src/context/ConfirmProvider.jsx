import { useCallback, useState } from 'react'
import { ConfirmContext } from '../hooks/useConfirm'
import Button from '../components/ui/Button'
import CloseButton from '../components/ui/CloseButton'
import Modal from '../components/ui/Modal'

/** Satu dialog konfirmasi untuk seluruh aplikasi, dipanggil lewat useConfirm(). */
export default function ConfirmProvider({ children }) {
  const [req, setReq] = useState(null)

  const confirm = useCallback(
    (options) =>
      new Promise((resolve) => {
        // Permintaan baru saat dialog masih terbuka: yang lama dianggap dibatalkan.
        setReq((prev) => {
          prev?.resolve(false)
          return { ...options, resolve }
        })
      }),
    [],
  )
  const settle = (result) => {
    req.resolve(result)
    setReq(null)
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      {/* ss-app: agar override mode gelap berlaku, karena dialog ini di luar tata letak halaman. */}
      <div className="ss-app">
        {req && (
          <Modal labelledBy="confirm-title" onClose={() => settle(false)} closeOnBackdrop className="w-[min(24rem,calc(100vw-2rem))]">
            <div className="flex items-center justify-between gap-3 bg-brand-line py-2 pl-5 pr-3">
              <h2 id="confirm-title" className="text-base font-bold font-display text-ink">{req.title}</h2>
              <CloseButton label="Batal" onClick={() => settle(false)} />
            </div>
            <div className="flex flex-col gap-4 p-5">
              <div className="flex flex-col gap-2 text-sm text-slate-700">{req.message}</div>
              <Button variant={req.danger ? 'danger' : 'primary'} onClick={() => settle(true)} className="w-full min-h-11">{req.confirmLabel ?? 'Ya'}</Button>
            </div>
          </Modal>
        )}
      </div>
    </ConfirmContext.Provider>
  )
}
