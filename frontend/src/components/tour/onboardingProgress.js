// Kemajuan onboarding per akun. Logika murni (tanpa React) supaya bisa dites.
// status: 'new' (belum pernah dimulai), 'active', 'done', 'skipped'.

export const PROGRESS_EVENT = 'onboarding:changed'
const key = (userId) => `safesesi_onboarding:${userId}`

export function readProgress(userId, storage = globalThis.localStorage) {
  try {
    const saved = JSON.parse(storage.getItem(key(userId)))
    if (saved && ['active', 'done', 'skipped'].includes(saved.status) && Number.isInteger(saved.step)) return saved
  } catch {
    // penyimpanan ditolak atau isinya rusak: anggap belum pernah dimulai
  }
  return { status: 'new', step: 0 }
}

export function writeProgress(userId, progress, storage = globalThis.localStorage) {
  try {
    storage.setItem(key(userId), JSON.stringify(progress))
  } catch {
    // penyimpanan ditolak browser; onboarding tetap jalan selama halaman terbuka
  }
  globalThis.window?.dispatchEvent?.(new Event(PROGRESS_EVENT))
}

const ONBOARDING_ROLES = new Set(['student', 'lecturer', 'admin'])

/** Akun yang onboarding-nya belum dimulai atau masih berjalan. Panduan fitur otomatis menunggu sampai ini selesai. */
export function isOnboardingPending(userId, role, storage = globalThis.localStorage) {
  if (!ONBOARDING_ROLES.has(role) || !userId) return false
  const { status } = readProgress(userId, storage)
  return status === 'new' || status === 'active'
}

/** Syarat selesai jenis `route`: `done.path` berupa teks (sama persis) atau RegExp. */
export function routeDone(done, pathname) {
  if (done?.type !== 'route') return false
  return done.path instanceof RegExp ? done.path.test(pathname) : done.path === pathname
}
