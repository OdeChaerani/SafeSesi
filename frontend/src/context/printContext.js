import { createContext, useContext } from 'react'

/** true selama halaman evaluasi disiapkan untuk dicetak (PDF lengkap): semua tab terbuka, kontrol interaktif disembunyikan. */
export const PrintContext = createContext(false)
export const usePrinting = () => useContext(PrintContext)
