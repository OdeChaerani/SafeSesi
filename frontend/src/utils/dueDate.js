// Tenggat latihan kelas (item.due_at ISO, item.lock_after_due). Semua fungsi menerima `now` (ms) agar bisa diuji.

export const isPastDue = (item, now = Date.now()) => Boolean(item.due_at) && new Date(item.due_at).getTime() < now

/** Tenggat lewat dan dosen memilih mengunci: latihan tidak bisa dimulai lagi (backend yang menegakkan). */
export const isLocked = (item, now = Date.now()) => Boolean(item.lock_after_due) && isPastDue(item, now)

/** Semua percobaan dan sesi yang ditetapkan dosen sudah terpakai (latihan kelas); backend juga menolak memulai lagi. */
export const isFinished = (item) =>
  item.max_attempts != null &&
  !item.active_session_id &&
  item.attempts_used >= item.max_attempts &&
  item.completed_attempts >= item.max_attempts * (item.required_sessions ?? 1)

/** Tenggat lewat dan sesi yang ditetapkan dosen untuk satu percobaan belum semuanya selesai (bukan sekadar batas percobaan). */
export const isOverdue = (item, now = Date.now()) =>
  isPastDue(item, now) && !(item.completed_attempts >= (item.required_sessions ?? 1))

/** Tenggat lewat dan belum pernah diselesaikan. */
export const isLate = (item, now = Date.now()) => isPastDue(item, now) && !(item.completed_attempts > 0)

/** Latihan belum selesai dengan tenggat paling dekat yang belum lewat, atau null. */
export function nearestDue(items, now = Date.now()) {
  const upcoming = items.filter((item) => item.due_at && !(item.completed_attempts > 0) && !isPastDue(item, now))
  return upcoming.reduce((best, item) => (!best || new Date(item.due_at) < new Date(best.due_at) ? item : best), null)
}

/**
 * Latihan belum selesai, tenggat terdekat (termasuk yang terlambat) lebih dulu, lalu yang tanpa tenggat.
 * Yang sudah terkunci tidak bisa dikerjakan lagi, jadi ditaruh paling bawah.
 */
export function pendingByDue(items, now = Date.now()) {
  const rank = (item) => (isLocked(item, now) ? Infinity : item.due_at ? new Date(item.due_at).getTime() : Number.MAX_VALUE)
  return items.filter((item) => !(item.completed_attempts > 0)).sort((a, b) => (rank(a) > rank(b)) - (rank(a) < rank(b)))
}

/**
 * Urutan menurut tenggat `item[key]`: 'dekat' atau 'jauh' dihitung dari sekarang; yang sudah lewat menyusul,
 * yang tanpa tenggat paling bawah. `order` lain = urutan asli.
 */
export function sortByDue(items, order, key = 'due_at', now = Date.now()) {
  if (order !== 'dekat' && order !== 'jauh') return items
  const rank = (item) => {
    if (!item[key]) return [2, 0]
    const diff = new Date(item[key]).getTime() - now
    if (diff < 0) return [1, -diff] // yang baru saja lewat lebih dulu
    return [0, order === 'dekat' ? diff : -diff]
  }
  return [...items].sort((a, b) => {
    const [groupA, a2] = rank(a)
    const [groupB, b2] = rank(b)
    return groupA - groupB || a2 - b2
  })
}

const MINUTE = 60_000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

/** "12 hari lagi", "5 jam lagi", "20 menit lagi". */
export function formatRemaining(due, now = Date.now()) {
  const diff = new Date(due).getTime() - now
  if (diff >= DAY) return `${Math.floor(diff / DAY)} hari lagi`
  if (diff >= HOUR) return `${Math.floor(diff / HOUR)} jam lagi`
  return `${Math.max(1, Math.floor(diff / MINUTE))} menit lagi`
}

const wibDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Jakarta' }) // YYYY-MM-DD

/** `count` hari mulai hari ini (WIB), masing-masing dengan latihan yang tenggatnya jatuh pada hari itu. */
export function dueDays(items, now = Date.now(), count = 14) {
  return Array.from({ length: count }, (_, i) => {
    const date = wibDate.format(now + i * DAY)
    return { date, items: items.filter((item) => item.due_at && wibDate.format(new Date(item.due_at)) === date) }
  })
}

/** Ada latihan yang tenggatnya setelah tanggal WIB `date` (YYYY-MM-DD)? */
export const hasDueAfter = (items, date) => items.some((item) => item.due_at && wibDate.format(new Date(item.due_at)) > date)
