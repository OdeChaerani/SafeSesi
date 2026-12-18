import { createContext, useContext } from 'react'

/** true selama halaman evaluasi disiapkan untuk dicetak (Unduh PDF): semua tab terbuka, kontrol interaktif disembunyikan. */
export const PrintContext = createContext(false)
export const usePrinting = () => useContext(PrintContext)
