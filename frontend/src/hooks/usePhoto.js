import { useEffect, useState } from 'react'
import { loadPhoto } from '../services/photos'

/** Alamat foto pengguna, atau undefined selama dimuat atau bila tidak punya foto (version kosong). */
export function usePhoto(userId, version) {
  const [loaded, setLoaded] = useState({ key: '', src: undefined })
  const key = version ? `${userId}:${version}` : ''
  useEffect(() => {
    if (!key) return undefined
    let stale = false
    loadPhoto(userId, version).then((src) => {
      if (!stale) setLoaded({ key, src: src ?? undefined })
    })
    return () => {
      stale = true
    }
  }, [key, userId, version])
  return loaded.key === key ? loaded.src : undefined
}
