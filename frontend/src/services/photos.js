import { request } from './api'

// Satu foto dimuat sekali per versi (photo_v berubah tiap unggah). Hasilnya alamat blob, atau null bila tidak ada.
const cache = new Map()

/** Foto pengguna sebagai alamat blob yang bisa dipakai <img>; null bila tidak ada atau tidak boleh dilihat. */
export function loadPhoto(userId, version) {
  const key = `${userId}:${version}`
  if (!cache.has(key)) {
    cache.set(
      key,
      request(`/users/${userId}/photo`, { as: 'blob' })
        .then((blob) => URL.createObjectURL(blob))
        .catch(() => {
          cache.delete(key) // gagal sementara: coba lagi pada pemuatan berikutnya
          return null
        }),
    )
  }
  return cache.get(key)
}
