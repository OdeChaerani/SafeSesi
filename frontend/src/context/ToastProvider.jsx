import { useCallback, useMemo, useRef, useState } from 'react'
import { ToastContext } from '../hooks/useToasts'
import Toasts from '../components/ui/Toasts'

/** Satu wadah notifikasi untuk seluruh aplikasi; toast bertahan saat pindah halaman. */
export default function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const nextId = useRef(0)

  const addToast = useCallback((type, message) => {
    const id = ++nextId.current
    setToasts((prev) => [...prev, { id, type, message }])
  }, [])
  const dismissToast = useCallback((id) => setToasts((prev) => prev.filter((t) => t.id !== id)), [])
  const value = useMemo(() => ({ addToast }), [addToast])

  return (
    <ToastContext.Provider value={value}>
      {children}
      <Toasts toasts={toasts} onDismiss={dismissToast} />
    </ToastContext.Provider>
  )
}
