/** Durasi dalam bahasa Indonesia: "0 menit", "kurang dari 1 menit", "45 menit", "2 jam 5 menit". */
export function formatDuration(seconds) {
  if (seconds > 0 && seconds < 60) return 'kurang dari 1 menit'
  const minutes = Math.floor((seconds || 0) / 60)
  if (minutes < 60) return `${minutes} menit`
  const rest = minutes % 60
  return `${Math.floor(minutes / 60)} jam${rest ? ` ${rest} menit` : ''}`
}

/** Posisi pada garis waktu sesi sebagai menit:detik. */
export function formatClock(ms) {
  const seconds = Math.floor(ms / 1000)
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

const dateTime = new Intl.DateTimeFormat('id-ID', {
  timeZone: 'Asia/Jakarta',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
})

/** Tanggal panjang, mis. "20 Desember 2026". */
export const formatDate = (value) => new Date(value).toLocaleDateString('id-ID', { dateStyle: 'long' })

/** Tanggal dan jam di zona Asia/Jakarta. */
export const formatDateTime = (value) => `${dateTime.format(new Date(value))} WIB`

/** Nilai dosen dengan koma desimal bila perlu: 85 -> "85", 80.5 -> "80,5". */
export function formatScore(score) {
  return Number.isInteger(score) ? String(score) : score.toFixed(1).replace('.', ',')
}

/** NIP 18 digit: 8 digit, 6 digit, 1 digit, 3 digit. Identitas lain tetap utuh. */
export function formatNip(value) {
  if (!value) return ''
  const compact = value.replace(/\s/g, '')
  return /^\d{18}$/.test(compact)
    ? compact.replace(/^(\d{8})(\d{6})(\d)(\d{3})$/, '$1 $2 $3 $4')
    : value
}
