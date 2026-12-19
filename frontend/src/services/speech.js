// Suara: transkripsi ucapan konselor (Groq, lewat backend) dan audio ucapan klien (ElevenLabs, lewat backend).
// API key tidak pernah ada di frontend.
import { request } from './api'

/** Kirim rekaman (Blob webm). Hasil: { text, words: [{word, start_ms, end_ms}], duration_ms }.
 * preview = teks sementara selama masih merekam (dicatat terpisah di log backend). */
export const transcribeAudio = (sessionId, blob, { preview = false } = {}) =>
  request(`/sessions/${sessionId}/transcribe${preview ? '?preview=true' : ''}`, {
    method: 'POST',
    headers: { 'Content-Type': blob.type.split(';')[0] || 'audio/webm' },
    body: blob,
  })

/** Lapor ke backend bahwa suara klien tidak terdengar (hanya kode alasan; gagal melapor tidak mengganggu sesi). */
export const reportVoiceFailure = (sessionId, body) =>
  request(`/sessions/${sessionId}/voice-failure`, { method: 'POST', body: JSON.stringify(body) }).catch(() => {})

/** Audio base64 (MP3) dari backend menjadi ArrayBuffer untuk didekode Web Audio. */
export const decodeBase64Audio = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer

/** Ucapan klien pada giliran turnNo (expression = raut awal giliran, memilih nada suara): { audio: ArrayBuffer (MP3), visemes: [{viseme, start_ms, end_ms}], charEndMs: [ms per huruf] }. */
export async function getClientAudio(sessionId, turnNo, expression = 'neutral') {
  const { audio_base64: b64, visemes, char_end_ms: charEndMs } = await request(`/sessions/${sessionId}/turns/${turnNo}/audio?expression=${expression}`)
  return { audio: decodeBase64Audio(b64), visemes: visemes || [], charEndMs: charEndMs || [] }
}
