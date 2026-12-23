// Sesi latihan: membuat, memuat, mengirim giliran, dan mengakhiri.
import { postJson, request, requestNdjson } from './api'

/** POST /sessions. data = { scenario_id, mode, parent_session_id, class_id } */
export const createSession = (data) => postJson('/sessions', data)

/** GET /sessions: riwayat milik sendiri (terbaru dulu) beserta hitungan ringkasan. */
export function listSessions({ limit, type, scenarioId, status }) {
  const params = new URLSearchParams({ limit })
  if (type) params.set('type', type)
  if (scenarioId) params.set('scenario_id', scenarioId)
  if (status) params.set('status', status)
  return request(`/sessions?${params}`)
}

/** GET /sessions/{id}: ringkasan publik skenario dan transkrip. */
export const getSession = (sessionId) => request(`/sessions/${sessionId}`)

/** GET /sessions/{id}/briefing-topics: topik sesi induk yang sudah punya catatan. */
export const getBriefingTopics = (sessionId) => request(`/sessions/${sessionId}/briefing-topics`)

/** POST /sessions/{id}/turns. turn = { content, start_ms, end_ms, sent_ms, words? }; words hanya untuk suara. */
/** Pengamatan vokal sesi: { vocal: { turns }, face }. */
// Tab Suara & wajah dan tab Transkrip memakai data yang sama: satu permintaan dibagi, dibuang setelah gagal atau 30 detik.
// shortcut: cache per halaman tanpa invalidasi lain; cukup karena sesi yang dievaluasi sudah selesai (data tidak bertambah).
const OBSERVATIONS_TTL_MS = 30_000
const observationRequests = new Map()
export function getObservations(sessionId) {
  let pending = observationRequests.get(sessionId)
  if (!pending) {
    pending = request(`/sessions/${sessionId}/observations`)
    observationRequests.set(sessionId, pending)
    const drop = () => observationRequests.delete(sessionId)
    pending.catch(drop)
    setTimeout(drop, OBSERVATIONS_TTL_MS)
  }
  return pending
}

export const sendTurn = (sessionId, turn) => postJson(`/sessions/${sessionId}/turns`, turn)

/**
 * Seperti sendTurn, tetapi kalimat balasan klien dan suaranya tiba selagi Peran B masih menulis.
 * onEvent menerima { type: 'sentence', index, text, expression, audio_base64 | audio_error, visemes, char_end_ms }.
 * Mengembalikan peristiwa akhir (isinya sama dengan balasan sendTurn, plus voice_mismatch).
 */
export const sendTurnStream = (sessionId, turn, onEvent) => requestNdjson(`/sessions/${sessionId}/turns/stream`, turn, onEvent)

/** POST /sessions/{id}/end. Durasi dihitung server (jam dinding sejak sesi dibuat). */
export const endSession = (sessionId) => postJson(`/sessions/${sessionId}/end`)

/** DELETE /sessions/{id}: satu sesi latihan mandiri (hanya sesi yang belum punya lanjutan). */
export const deleteSession = (sessionId) => request(`/sessions/${sessionId}`, { method: 'DELETE' })

/** DELETE /sessions/{id}/attempt: percobaan yang memuat sesi itu, beserta semua sesinya. */
export const deleteAttempt = (sessionId) => request(`/sessions/${sessionId}/attempt`, { method: 'DELETE' })

/** DELETE /sessions?scenario_id=: seluruh riwayat latihan mandiri dengan satu klien. */
export const deleteClientHistory = (scenarioId) => request(`/sessions?scenario_id=${scenarioId}`, { method: 'DELETE' })
