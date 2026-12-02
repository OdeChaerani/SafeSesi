// Mengirim persetujuan kamera dan hasil analisis wajah ke server. Yang dikirim hanya label, peluang, keyakinan
// pendeteksi, jumlah wajah, waktu, dan alasan tidak layak; tidak pernah gambar.
import { postJson } from '../api'

/** Versi teks persetujuan kamera yang ditampilkan ke mahasiswa; naikkan bila teksnya berubah. */
export const CAMERA_CONSENT_VERSION = 'v1'

export const postConsent = (kind, granted) => postJson('/consents', { kind, granted, version: CAMERA_CONSENT_VERSION })

export const postFaceFrames = (sessionId, frames) => postJson(`/sessions/${sessionId}/face-observations`, { frames })
