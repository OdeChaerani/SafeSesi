import { useCallback, useEffect, useState } from 'react'
import { listResetRequests } from '../services/admin'

const CHANGED = 'safesesi:reset-requests-changed'

/** Dipanggil setelah permintaan ditangani agar penanda di menu dan daftarnya ikut diperbarui. */
export const notifyResetRequestsChanged = () => window.dispatchEvent(new Event(CHANGED))

/**
 * Permintaan atur ulang kata sandi yang belum ditangani. `enabled` false (bukan admin) = tidak memanggil server.
 * Muat ulang tiap ada perubahan dan tiap tab kembali dibuka.
 */
export function useResetRequests(enabled) {
  const [state, setState] = useState({ items: [], total: 0, error: null, loaded: false })

  const reload = useCallback(() => {
    if (!enabled) return
    listResetRequests()
      .then((data) => setState({ items: data.items, total: data.total, error: null, loaded: true }))
      .catch((error) => setState((prev) => ({ ...prev, error, loaded: true })))
  }, [enabled])

  useEffect(() => {
    reload()
    window.addEventListener(CHANGED, reload)
    document.addEventListener('visibilitychange', reload)
    return () => {
      window.removeEventListener(CHANGED, reload)
      document.removeEventListener('visibilitychange', reload)
    }
  }, [reload])

  return { ...state, reload }
}
