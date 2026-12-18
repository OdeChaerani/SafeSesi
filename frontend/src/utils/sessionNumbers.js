/** Sesi satu daftar campuran, dikelompokkan per skenario dan konteks (mandiri atau kelas tertentu). */
export function groupByContext(newestFirst) {
  const groups = new Map()
  for (const item of newestFirst) {
    const key = `${item.scenario_id}-${item.class_id}`
    groups.set(key, [...(groups.get(key) ?? []), item])
  }
  // Urutan grup mengikuti sesi terbarunya.
  return [...groups.values()].map(numberSessions)
}

/**
 * Daftar sesi satu konteks (terbaru dulu) diberi percobaan dan nomor sesi (tertua = 1).
 * Percobaan = sesi tanpa induk beserta lanjutannya. Data lama yang bercabang tetap satu percobaan.
 * hasNext: sudah punya lanjutan, jadi tidak bisa dilanjutkan lagi.
 */
export function numberSessions(newestFirst) {
  const done = new Map()
  const sizes = new Map()
  let attempts = 0
  for (const item of [...newestFirst].reverse()) {
    const parent = done.get(item.parent_session_id)
    const rootId = parent ? parent.rootId : item.id
    const number = (sizes.get(rootId) ?? 0) + 1
    sizes.set(rootId, number)
    const attempt = parent ? parent.attempt : ++attempts
    done.set(item.id, { ...item, rootId, attempt, number, parentNumber: parent?.number, hasNext: false })
    if (parent) parent.hasNext = true
  }
  return newestFirst.map((item) => done.get(item.id))
}

export const DURATION_FILTERS = [
  ['all', 'Semua durasi'],
  ['long', 'Lebih dari 5 menit'],
  ['short', '5 menit atau kurang'],
]

export const EVALUATION_FILTERS = [
  ['all', 'Semua evaluasi'],
  ['graded', 'Sudah dinilai'],
  ['ungraded', 'Belum dinilai'],
]

/** Satu entri per percobaan, terbaru dulu: sesi terakhirnya dan total durasi seluruh sesinya. Masukan: hasil numberSessions. */
export function summarizeAttempts(sessions) {
  const byAttempt = new Map()
  for (const session of [...sessions].reverse()) {
    const entry = byAttempt.get(session.rootId) ?? { attempt: session.attempt, rootId: session.rootId, seconds: 0 }
    entry.seconds += session.duration_seconds ?? 0
    entry.latest = session
    byAttempt.set(session.rootId, entry)
  }
  return [...byAttempt.values()].sort((a, b) => b.attempt - a.attempt)
}

/** shortSeconds: batas sesi pendek (SHORT_SESSION_S di evaluationShared); diberikan dari luar agar berkas ini tetap murni. */
export function matchesAttemptFilter(entry, filter, shortSeconds) {
  if (filter === 'long') return entry.seconds > shortSeconds
  if (filter === 'short') return entry.seconds <= shortSeconds
  if (filter === 'graded') return entry.latest.evaluation_status === 'completed'
  if (filter === 'ungraded') return entry.latest.status === 'completed' && entry.latest.evaluation_status === 'none'
  return true
}
