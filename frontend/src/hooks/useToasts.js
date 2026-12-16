import { createContext, useContext } from 'react'

export const ToastContext = createContext(null)

/** Memunculkan notifikasi lewat ToastProvider: addToast(type, message), type 'success' | 'warning' | 'error'. */
export function useToasts() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error('useToasts harus dipakai di dalam <ToastProvider>.')
  return ctx
}
