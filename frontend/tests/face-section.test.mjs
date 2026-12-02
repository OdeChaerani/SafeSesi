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

test('data layak: ringkasan dengan pola "ekspresi wajahmu tampak", cakupan, dan satu penafian', () => {
  const html = render({ ...base, turns: [row()] })
  assert.match(html, /Ekspresi wajah paling sering tampak sedih \(80% dari bagian yang terlihat\)\./)
  assert.match(html, /Sedih<span[^>]*>80%<\/span>/) // persentase di sumbu y, huruf awal besar
  assert.doesNotMatch(html, /aria-label="Porsi ekspresi"/) // tidak ada lagi baris persentase terpisah
  assert.match(html, /Wajah terlihat 80%/) // di kanan atas kartu
  assert.doesNotMatch(html, /bukan emosi yang dirasakan|tidak memengaruhi skor MITI/) // penafian hanya di catatan bawah tab
  assert.doesNotMatch(html, /kamu|\bwajahmu|\bsuaramu|\b[a-z]+mu\b|kepastian emosi/)
  assert.doesNotMatch(html, /skor rata-rata|frame layak|Detail teknis|Rincian per giliran/) // angka teknis tidak ditampilkan
})

test('ringkasan: di bawah 50% ditulis bervariasi', () => {
  const html = render({ ...base, turns: [row({ frame_expressions: { neutral: 3, sad: 2, happy: 2 }, usable_frames: 7, expression: 'neutral' })] })
  assert.match(html, /Ekspresi wajah bervariasi, paling sering tampak netral \(43% dari bagian yang terlihat\)\./)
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

const sessionTurns = [
  { turn_no: 1, speaker: 'counselor', content: 'Ceritakan lebih lanjut.', start_ms: 0, end_ms: 4000 },
  { turn_no: 2, speaker: 'client', content: 'Aku capek sekali.', start_ms: 5000, end_ms: 9000 },
  { turn_no: 3, speaker: 'counselor', content: 'Capek bagaimana?', start_ms: 10000, end_ms: 14000 },
  { turn_no: 4, speaker: 'client', content: 'Semuanya menumpuk.', start_ms: 15000, end_ms: 20000 },
]
const laneFace = () => ({
  ...base,
  turns: [
    row({ turn_no: 1, start_ms: 0, expression: 'sad' }),
    row({ turn_no: 2, start_ms: 5000, speaker: 'client', expression: 'happy' }),
    row({ turn_no: 3, start_ms: 10000, enough: false, usable_frames: 0, expression: null, score: null, frame_expressions: null, unusable_reasons: { no_face: 5 } }),
    row({ turn_no: 4, start_ms: 15000, speaker: 'client', expression: 'sad' }),
  ],
})

test('grafik jalur: jalur hanya kelas yang muncul (urutan tetap), batang per segmen, arsir tanpa data, garis awal giliran konselor', () => {
  const html = renderFace(FaceSection, { face: laneFace(), turns: sessionTurns })
  assert.deepEqual([...html.matchAll(/data-lane="(\w+)"/g)].map((m) => m[1]), ['happy', 'sad']) // tidak ada jalur untuk kelas yang tidak muncul
  assert.deepEqual([...html.matchAll(/data-bar="(\w+)"/g)].map((m) => m[1]), ['sad', 'happy', 'sad'])
  assert.equal((html.match(/data-gap=/g) ?? []).length, 1)
  assert.deepEqual([...html.matchAll(/data-marker="(\d+)"/g)].map((m) => m[1]), ['1', '3']) // hanya giliran konselor
  assert.match(html, /K01 · 00:00–00:04|#1 · 00:00–00:04/) // nomor giliran dan rentang waktu, tanpa kutipan
  assert.doesNotMatch(html.slice(html.indexOf('data-marker')), /^[\s\S]{0,400}Ceritakan lebih lanjut/)
  assert.match(html, /Arsir: wajah kurang terlihat/)
  assert.match(html, /Alur ekspresi wajah: sedih 00:00-00:05, senang 00:05-00:10, wajah kurang terlihat 00:10-00:15, sedih 00:15-00:20/)
})

test('grafik jalur: tidak ada penghubung antarbaris (tanpa garis atau path)', () => {
  const html = renderFace(FaceSection, { face: laneFace(), turns: sessionTurns })
  assert.doesNotMatch(html, /<svg|<path|<polyline/)
})

test('tanpa ekspresi sama sekali: tidak ada grafik, kalimat netral', () => {
  const none = row({ turn_no: 1, enough: false, usable_frames: 0, expression: null, score: null, frame_expressions: null, unusable_reasons: { no_face: 5 } })
  const html = renderFace(FaceSection, { face: { ...base, turns: [none] }, turns: sessionTurns })
  assert.doesNotMatch(html, /data-lane=/)
  assert.match(html, /Wajah kurang terlihat di kamera/)
})

test('tidak ada kartu "Saat ekspresimu bergeser"', () => {
  assert.doesNotMatch(renderFace(FaceSection, { face: laneFace(), turns: sessionTurns }), /Saat ekspresimu bergeser/)
})

test('catatan bawah tab: satu catatan yang memuat semua penafian', async () => {
  const { default: ObservationNote } = await server.ssrLoadModule('/src/components/evaluation/ObservationNote.jsx')
  const html = renderFace(ObservationNote, {})
  assert.match(html, /Ini hanya pengamatan, tidak memengaruhi skor MITI\./)
  assert.match(html, /bukan emosi yang dirasakan/)
  assert.equal((html.match(/<p/g) ?? []).length, 1)
})

test('lencana ekspresi: ikon + nama berhuruf awal besar, bukan kalimat', async () => {
  const { default: ExpressionBadge } = await server.ssrLoadModule('/src/components/evaluation/ExpressionBadge.jsx')
  const { EXPRESSION_ICON } = await server.ssrLoadModule('/src/utils/observationView.js')
  const html = renderFace(ExpressionBadge, { expression: 'happy' })
  assert.match(html, /sentiment_satisfied/)
  assert.match(html, />Senang</)
  assert.doesNotMatch(html, /tampak/)
  assert.deepEqual(Object.keys(EXPRESSION_ICON).sort(), ['angry', 'disgust', 'fear', 'happy', 'neutral', 'sad', 'surprise']) // semua kelas punya ikon
})

test('momen menonjol: ekspresi ditulis sebagai kalimat dengan ikon, tanpa menyapa pengguna', async () => {
  const { default: StandoutMoments } = await server.ssrLoadModule('/src/components/evaluation/StandoutMoments.jsx')
  const turn = { turn_no: 15, speaker: 'counselor', content: 'x', start_ms: 862000 }
  const items = [
    { turn, voice: null, deviation: null, expression: 'neutral', differs: true, dominant: 'happy' },
    { turn: { ...turn, turn_no: 17 }, voice: null, deviation: null, expression: 'happy', differs: false, dominant: 'happy' },
  ]
  const html = renderFace(StandoutMoments, { items, evaluation: null })
  assert.match(html, /Ekspresi konselor tampak <b>netral<\/b> pada giliran ini\s*, berbeda dari ekspresi yang paling sering di sesi ini \(<b>senang<\/b>\)\./)
  assert.match(html, /Ekspresi konselor tampak <b>senang<\/b> pada giliran ini\s*\./) // sama dengan yang paling sering: tanpa pembanding
  assert.match(html, /sentiment_neutral/)
  assert.doesNotMatch(html, /biasanya|kamu|[a-z]+mu\b/)
})
