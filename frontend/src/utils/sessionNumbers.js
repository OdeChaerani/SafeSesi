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
