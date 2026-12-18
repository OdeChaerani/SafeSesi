import assert from 'node:assert/strict'
import test from 'node:test'
import { expressionByTurn, expressionShares, faceSegments, sessionSpanMs, summarySentence, swimlane, visiblePercent, voiceByTurn } from '../src/utils/observationView.js'

const row = (turn_no, start_ms, over = {}) => ({
  turn_no, start_ms, speaker: 'counselor', frames: 5, usable_frames: 5, unusable_reasons: {}, multiple_faces: false,
  enough: true, expression: 'neutral', score: 0.5, frame_expressions: { neutral: 5 }, ...over,
})

test('panjang sesi: akhir giliran terakhir', () => {
  assert.equal(sessionSpanMs([{ start_ms: 0, end_ms: 4000 }, { start_ms: 5000, end_ms: 9000 }]), 9000)
  assert.equal(sessionSpanMs([]), 0)
})

test('segmen wajah: giliran berurutan dengan ekspresi sama digabung, menyambung tanpa celah', () => {
  const segs = faceSegments([row(1, 1000), row(2, 5000), row(3, 9000, { expression: 'sad' }), row(4, 14000)], 20000)
  assert.deepEqual(segs.map((s) => s.expression), ['neutral', 'sad', 'neutral'])
  assert.deepEqual(segs.map((s) => [s.startMs, s.endMs]), [[0, 9000], [9000, 14000], [14000, 20000]])
})

test('segmen wajah: giliran data tidak cukup digabung menjadi satu segmen tanpa label', () => {
  const weak = { enough: false, expression: null, score: null, usable_frames: 1 }
  const segs = faceSegments([row(1, 0, weak), row(2, 3000, weak)], 6000)
  assert.deepEqual(segs, [{ expression: null, startMs: 0, endMs: 6000 }])
})

test('ekspresi per giliran: hanya giliran dengan data cukup', () => {
  const face = { turns: [row(1, 0), row(2, 5000, { enough: false, expression: null, score: null }), row(3, 9000, { expression: 'happy', score: 0.8 })] }
  assert.deepEqual(expressionByTurn(face), { 1: { expression: 'neutral', score: 0.5 }, 3: { expression: 'happy', score: 0.8 } })
  assert.deepEqual(expressionByTurn(null), {})
})

test('suara per giliran: nilai terukur apa adanya, tanpa pembanding', () => {
  const vocal = { turns: [
    { turn_no: 1, usable: true, speaking_rate: 4.83, mean_pitch: 182.4, mean_energy: 0.0421 },
    { turn_no: 3, usable: false, speaking_rate: null, mean_pitch: null, mean_energy: null },
    { turn_no: 5, usable: true, speaking_rate: null, mean_pitch: 150, mean_energy: null },
  ] }
  const out = voiceByTurn(vocal)
  assert.deepEqual(out[1].map((v) => [v.icon, v.text, v.full]), [
    ['speed', '4,8 suku kata/dtk', 'Kecepatan: 4,8 suku kata/detik'],
    ['music_note', '182 Hz', 'Nada: 182 Hz'],
    ['volume_up', '0,042 RMS', 'Kekuatan: 0,042 RMS'],
  ])
  assert.deepEqual(out[5].map((v) => v.text), ['150 Hz'])
  assert.equal(out[3], undefined)
  assert.deepEqual(voiceByTurn(undefined), {})
})

test('porsi ekspresi: dari giliran dengan data cukup, persen utuh berjumlah 100', () => {
  const rows = [row(1, 0, { frame_expressions: { neutral: 6, sad: 3, happy: 1 } }), row(2, 1000, { enough: false, frame_expressions: null }), row(3, 2000, { frame_expressions: { neutral: 1, sad: 1, happy: 1 } })]
  const shares = expressionShares(rows)
  assert.deepEqual(shares.map((x) => [x.expression, x.count]), [['neutral', 7], ['sad', 4], ['happy', 2]])
  assert.equal(shares.reduce((n, x) => n + x.percent, 0), 100)
  assert.deepEqual(expressionShares([row(1, 0, { enough: false, frame_expressions: null })]), [])
})

test('kalimat ringkasan: batas 50% adalah aturan penyajian', () => {
  assert.equal(summarySentence([{ expression: 'neutral', count: 5, percent: 50 }, { expression: 'sad', count: 5, percent: 50 }]), 'Ekspresi wajah paling sering tampak netral (50% dari bagian yang terlihat).')
  assert.equal(summarySentence([{ expression: 'sad', count: 49, percent: 49 }, { expression: 'neutral', count: 30, percent: 30 }]), 'Ekspresi wajah bervariasi, paling sering tampak sedih (49% dari bagian yang terlihat).')
  assert.equal(summarySentence([]), null)
})

test('cakupan: persen sesi saat wajah terlihat', () => {
  assert.equal(visiblePercent({ frames_total: 100, unusable_fraction: 0.15 }), 85)
  assert.equal(visiblePercent({ frames_total: 0, unusable_fraction: null }), null)
})

test('grafik jalur: hanya kelas yang muncul, urutan tetap, rentang tanpa data terpisah, awal giliran konselor', () => {
  const turns = [
    { turn_no: 1, speaker: 'counselor', start_ms: 0, end_ms: 4000 }, { turn_no: 2, speaker: 'client', start_ms: 5000, end_ms: 9000 },
    { turn_no: 3, speaker: 'counselor', start_ms: 10000, end_ms: 14000 }, { turn_no: 4, speaker: 'client', start_ms: 15000, end_ms: 20000 },
  ]
  const faces = [
    row(1, 0, { expression: 'sad' }), row(2, 5000, { expression: 'happy', speaker: 'client' }),
    row(3, 10000, { enough: false, expression: null, usable_frames: 1 }), row(4, 15000, { expression: 'sad', speaker: 'client' }),
  ]
  const lane = swimlane(faceSegments(faces, 20000), turns)
  assert.deepEqual(lane.lanes, ['happy', 'sad']) // urutan tetap (BRD), tanpa kelas yang tidak muncul
  assert.deepEqual(lane.bars.map((b) => [b.expression, b.startMs, b.endMs]), [['sad', 0, 5000], ['happy', 5000, 10000], ['sad', 15000, 20000]])
  assert.deepEqual(lane.gaps, [{ startMs: 10000, endMs: 15000 }])
  assert.deepEqual(lane.markers.map((m) => [m.turn_no, m.startMs, m.endMs]), [[1, 0, 4000], [3, 10000, 14000]])
})
