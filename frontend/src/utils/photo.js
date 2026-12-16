// Foto profil: dipotong persegi dari tengah, dikecilkan ke 256 px, dan disimpan sebagai WebP.
// Batas ukuran sama dengan backend (api/admin.py) dan bucket.
export const PHOTO_MAX_BYTES = 150 * 1024
export const PHOTO_SIZE = 256

const toBlob = (canvas, type, quality) => new Promise((resolve) => canvas.toBlob(resolve, type, quality))

/** File gambar pilihan pengguna -> Blob WebP persegi, atau galat berpesan Indonesia bila bukan gambar atau terlalu besar. */
export async function squarePhoto(file) {
  if (!file.type.startsWith('image/')) throw new Error('Berkas yang dipilih bukan gambar.')
  let bitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    throw new Error('Gambar tidak dapat dibaca. Coba berkas JPEG, PNG, atau WebP.')
  }
  const side = Math.min(bitmap.width, bitmap.height)
  const canvas = Object.assign(document.createElement('canvas'), { width: PHOTO_SIZE, height: PHOTO_SIZE })
  canvas.getContext('2d').drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, PHOTO_SIZE, PHOTO_SIZE)
  bitmap.close?.()
  for (const quality of [0.85, 0.7, 0.5]) {
    const blob = await toBlob(canvas, 'image/webp', quality)
    if (blob?.type === 'image/webp' && blob.size <= PHOTO_MAX_BYTES) return blob
  }
  const jpeg = await toBlob(canvas, 'image/jpeg', 0.8) // peramban tanpa pengodean WebP
  if (jpeg && jpeg.size <= PHOTO_MAX_BYTES) return jpeg
  throw new Error('Foto terlalu besar setelah dikecilkan. Pilih gambar lain.')
}
