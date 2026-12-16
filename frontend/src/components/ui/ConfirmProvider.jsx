import { useCallback, useState } from 'react'
import { ConfirmContext } from '../../hooks/useConfirm'
import Button from './Button'
import Modal from './Modal'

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
            <h2 id="confirm-title" className="bg-brand-line px-5 py-4 text-base font-bold font-display text-ink">{req.title}</h2>
            <div className="flex flex-col gap-4 p-5">
              <p className="text-sm text-slate-700">{req.message}</p>
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => settle(false)} className="min-h-10">Batal</Button>
                <Button variant={req.danger ? 'danger' : 'primary'} onClick={() => settle(true)} className="min-h-10">{req.confirmLabel ?? 'Ya'}</Button>
              </div>
            </div>
          </Modal>
        )}
      </div>
    </ConfirmContext.Provider>
  )
}
