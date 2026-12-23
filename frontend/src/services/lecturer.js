import { request } from './api'

// Area dosen (baca saja) dan tinjauan sesi kelas.
export const getLecturerSummary = () => request('/lecturer/summary')
export const listLecturerClasses = () => request('/lecturer/classes')
export const getLecturerClass = (id) => request(`/lecturer/classes/${id}`)
/** Nilai tiap mahasiswa per latihan (rata-rata dan nilai tiap dosen) untuk satu kelas. */
export const getClassRecap = (id) => request(`/lecturer/classes/${id}/recap`)
/** `query` = query string hasil URLSearchParams. */
export const listReviewSessions = (query) => request(`/lecturer/sessions?${query}`)

/** Semua sesi selesai satu latihan di satu kelas (halaman demi halaman; backend membatasi 100 per halaman). */
export async function listActivitySessions(classId, scenarioId) {
  const items = []
  for (let page = 1; ; page += 1) {
    const data = await listReviewSessions(new URLSearchParams({ class_id: classId, scenario_id: scenarioId, page, per_page: 100 }))
    items.push(...data.items)
    if (data.items.length === 0 || items.length >= data.total) return items
  }
}

// Skenario milik dosen.
export const listOwnScenarios = () => request('/lecturer/scenarios')
export const getOwnScenario = (id) => request(`/lecturer/scenarios/${id}`)
export const saveOwnScenario = (id, content) =>
  request(id ? `/lecturer/scenarios/${id}` : '/lecturer/scenarios', { method: id ? 'PUT' : 'POST', body: JSON.stringify(content) })
export const deleteOwnScenario = (id) => request(`/lecturer/scenarios/${id}`, { method: 'DELETE' })
export const publishOwnScenario = (id) => request(`/lecturer/scenarios/${id}/publish`, { method: 'POST' })

/** Dosen: semua tinjauan + identitas mahasiswa. Mahasiswa: nilai dan catatan semua dosen yang sudah menilai sesinya. */
export const getReviews = (sessionId) => request(`/sessions/${sessionId}/reviews`)
export const saveReview = (sessionId, score, note) =>
  request(`/sessions/${sessionId}/review`, { method: 'PUT', body: JSON.stringify({ score, note }) })
export const removeReview = (sessionId) => request(`/sessions/${sessionId}/review`, { method: 'DELETE' })

// Penugasan latihan ke kelas.
export const listAssignableScenarios = (classId) => request(`/lecturer/classes/${classId}/assignable-scenarios`)
export const assignScenario = (classId, body) => request(`/lecturer/classes/${classId}/scenarios`, { method: 'POST', body: JSON.stringify(body) })
export const changeAssignment = (classId, scenarioId, body) =>
  request(`/lecturer/classes/${classId}/scenarios/${scenarioId}`, { method: 'PUT', body: JSON.stringify(body) })
export const removeAssignment = (classId, scenarioId) => request(`/lecturer/classes/${classId}/scenarios/${scenarioId}`, { method: 'DELETE' })

// Pengaturan khusus per mahasiswa pada satu latihan kelas (tenggat khusus dan/atau batas percobaan khusus).
export const listOverrides = (classId, scenarioId) => request(`/lecturer/classes/${classId}/scenarios/${scenarioId}/overrides`)
export const saveOverride = (classId, scenarioId, studentId, body) =>
  request(`/lecturer/classes/${classId}/scenarios/${scenarioId}/students/${studentId}/override`, { method: 'PUT', body: JSON.stringify(body) })
// Pengaturan khusus yang sama untuk beberapa mahasiswa sekaligus (satu transaksi): body = { student_ids, due_at, max_attempts, reason }.
export const saveOverrides = (classId, scenarioId, body) =>
  request(`/lecturer/classes/${classId}/scenarios/${scenarioId}/overrides`, { method: 'PUT', body: JSON.stringify(body) })
export const removeOverride = (classId, scenarioId, studentId) =>
  request(`/lecturer/classes/${classId}/scenarios/${scenarioId}/students/${studentId}/override`, { method: 'DELETE' })
