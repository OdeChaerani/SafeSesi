import { useEffect, useState } from 'react'
import { checkUsersBulk } from '../services/admin'

/**
 * Tanyakan ke server isian mana yang sudah terdaftar, sesaat setelah berhenti mengetik. `rows` = isi permintaan per akun
 * (kosong = tidak memeriksa). Hasil: { checking, taken: [{ row, field, detail }] } untuk `rows` yang sekarang.
 */
export function useTakenAccounts(rows) {
  const query = rows.length ? JSON.stringify(rows) : ''
  const [checked, setChecked] = useState({ query: '', taken: [] })
  useEffect(() => {
    if (!query) return undefined
    const timer = setTimeout(async () => {
      let taken = []
      try {
        ({ taken } = await checkUsersBulk(JSON.parse(query)))
      } catch {
        // Pemeriksaan gagal tidak menghalangi: saat dibuat, server tetap menolak yang ganda.
      }
      setChecked({ query, taken })
    }, 400)
    return () => clearTimeout(timer)
  }, [query])
  const checking = query !== '' && checked.query !== query
  return { checking, taken: query && !checking ? checked.taken : [] }
}
