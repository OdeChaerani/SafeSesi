import { createContext, useContext } from 'react'

export const ConfirmContext = createContext(null)

/** Pengganti window.confirm: `await confirm({ title, message, confirmLabel, danger })` bernilai true bila disetujui. */
export function useConfirm() {
  const confirm = useContext(ConfirmContext)
  if (!confirm) throw new Error('useConfirm harus dipakai di dalam <ConfirmProvider>.')
  return confirm
}
