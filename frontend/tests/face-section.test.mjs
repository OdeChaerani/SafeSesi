// Tes perilaku FaceSection dengan data tiruan. JSX dimuat lewat Vite (mode SSR), dirender ke HTML statis.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server
let FaceSection, renderFace
before(async () => {
  server = await createServer({ root: process.cwd(), server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'silent' })
  ;({ renderFace } = await server.ssrLoadModule('/tests/render-helper.mjs'))
  FaceSection = (await server.ssrLoadModule('/src/components/evaluation/FaceSection.jsx')).default
})
after(() => server.close())

const turns = [
  { turn_no: 1, speaker: 'counselor', content: 'Ceritakan lebih lanjut.' },
  { turn_no: 2, speaker: 'client', content: 'Aku capek sekali.' },
]
const base = { camera_consent: true, frames_total: 10, frames_unusable: 2, unusable_fraction: 0.2, turns: [] }
const row = (over) => ({
  turn_no: 1, speaker: 'counselor', start_ms: 65000, frames: 5, usable_frames: 5, unusable_reasons: {},
  multiple_faces: false, enough: true, expression: 'sad', score: 0.61, scores: {}, frame_expressions: { sad: 4, neutral: 1 }, ...over,
})
const render = (face) => renderFace(FaceSection, { face, turns })

test('data layak: kalimat prediksi, bukan kepastian emosi', () => {
  const html = render({ ...base, turns: [row()] })
  assert.match(html, /menyerupai ekspresi <b>sedih<\/b>/)
  assert.match(html, /5 frame layak/)
  assert.match(html, /Saat kamu berbicara/)
  assert.match(html, /netral 1, sedih 4/)
  assert.match(html, /bukan kepastian emosi/)
  assert.match(html, /20% di antaranya tidak layak/)
})

test('data tidak layak: tampil "data tidak cukup" dan alasannya, tanpa label', () => {
  const html = render({ ...base, turns: [row({ turn_no: 2, speaker: 'client', enough: false, usable_frames: 1, expression: null, score: null, frame_expressions: {}, unusable_reasons: { no_face: 3, face_too_small: 1 } })] })
  assert.match(html, /Data tidak cukup: hanya 1 dari 5 frame yang layak/)
  assert.match(html, /wajah tidak terdeteksi 3×, wajah terlalu kecil di frame 1×/)
  assert.match(html, /Saat kamu mendengarkan klien/)
  assert.doesNotMatch(html, /menyerupai ekspresi/)
})

test('lebih dari satu wajah: ada penandanya', () => {
  assert.match(render({ ...base, turns: [row({ multiple_faces: true })] }), /lebih dari satu wajah/)
  assert.doesNotMatch(render({ ...base, turns: [row()] }), /lebih dari satu wajah/)
})

test('kamera ditolak: dijelaskan tidak diamati, tanpa daftar giliran', () => {
  const html = render({ camera_consent: false, frames_total: 0, frames_unusable: 0, unusable_fraction: 0, turns: [] })
  assert.match(html, /Kamera tidak digunakan pada sesi ini/)
  assert.doesNotMatch(html, /<ol/)
})

test('belum ada data: pesan netral', () => {
  const html = render({ camera_consent: null, frames_total: 0, frames_unusable: 0, unusable_fraction: 0, turns: [] })
  assert.match(html, /Belum ada pengamatan wajah untuk sesi ini/)
  assert.doesNotMatch(html, /<ol/)
})
