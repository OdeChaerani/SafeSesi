import assert from 'node:assert/strict'
import test from 'node:test'
import { MAX_STANDOUT_TURNS, expressionByTurn, expressionShares, faceSegments, ratioDeviation, sessionSpanMs, standoutTurns, summarySentence, swimlane, visiblePercent, voiceByTurn, voiceSentence, voiceSummarySentences } from '../src/utils/observationView.js'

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

test('selisih dari rata-rata sendiri: terbesar di antara tiga ukuran, null bila tidak ada rasio', () => {
  assert.ok(Math.abs(ratioDeviation({ rate_ratio: 1.3, pitch_ratio: 1.1, energy_ratio: 0.9 }) - Math.log(1.3)) < 1e-9)
  assert.ok(ratioDeviation({ rate_ratio: 0.7 }) > ratioDeviation({ rate_ratio: 1.3 })) // |ln 0,7| > |ln 1,3|
  assert.equal(ratioDeviation({ rate_ratio: null, pitch_ratio: null, energy_ratio: null }), null)
})

test('ekspresi per giliran: hanya giliran dengan data cukup', () => {
  const face = { turns: [row(1, 0), row(2, 5000, { enough: false, expression: null, score: null }), row(3, 9000, { expression: 'happy', score: 0.8 })] }
  assert.deepEqual(expressionByTurn(face), { 1: { expression: 'neutral', score: 0.5 }, 3: { expression: 'happy', score: 0.8 } })
  assert.deepEqual(expressionByTurn(null), {})
})

test('suara per giliran: hanya yang terukur dan punya rasio', () => {
  const vocal = { turns: [
    { turn_no: 1, usable: true, rate_ratio: 1.3, pitch_ratio: 1.1, energy_ratio: null },
    { turn_no: 3, usable: false, rate_ratio: null, pitch_ratio: null, energy_ratio: null },
    { turn_no: 5, usable: true, rate_ratio: null, pitch_ratio: null, energy_ratio: null },
  ] }
  assert.deepEqual(voiceByTurn(vocal), { 1: 'kecepatan 30% lebih cepat · nada 10% lebih tinggi dari rata-rata sesi' })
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

const cTurn = (n, start) => ({ turn_no: n, speaker: 'counselor', start_ms: start, content: `ucapan ${n}` })
const vRow = (n, ratios = {}) => ({ turn_no: n, usable: true, rate_ratio: 1, pitch_ratio: 1, energy_ratio: 1, ...ratios })

test('momen menonjol: ekspresi berbeda dari yang paling sering diutamakan, lalu selisih suara; terurut waktu', () => {
  const turns = [cTurn(1, 0), cTurn(3, 10000), cTurn(5, 20000), cTurn(7, 30000), cTurn(9, 40000)]
  const faceTurns = [
    row(1, 0, { frame_expressions: { neutral: 9 } }), row(3, 10000, { frame_expressions: { neutral: 9 } }),
    row(5, 20000, { expression: 'sad', frame_expressions: { neutral: 1 } }), // beda dari yang paling sering, suara biasa
    row(7, 30000, { frame_expressions: { neutral: 9 } }), row(9, 40000, { frame_expressions: { neutral: 9 } }),
  ]
  const vocalRows = [vRow(1, { rate_ratio: 1.05 }), vRow(3, { rate_ratio: 1.4 }), vRow(5), vRow(7, { rate_ratio: 0.6 }), { turn_no: 9, usable: false }]
  const out = standoutTurns({ vocalRows, faceTurns, turns })
  assert.equal(out.length, MAX_STANDOUT_TURNS)
  assert.deepEqual(out.map((x) => x.turn.turn_no), [3, 5, 7]) // 5 (ekspresi beda) lebih dulu, lalu 7 (0,6) dan 3 (1,4); tampil menurut waktu
  assert.equal(out.find((x) => x.turn.turn_no === 5).differs, true)
  assert.equal(out.find((x) => x.turn.turn_no === 5).voice?.rate_ratio, 1) // suara tetap ikut disertakan
  assert.equal(out.find((x) => x.turn.turn_no === 9), undefined) // suara tidak terukur dan ekspresi sama: tidak menonjol
})

test('momen menonjol: tanpa data wajah, tetap bisa dari suara; giliran klien tidak pernah masuk', () => {
  const turns = [cTurn(1, 0), { turn_no: 2, speaker: 'client', start_ms: 5000, content: 'x' }, cTurn(3, 10000)]
  const out = standoutTurns({ vocalRows: [vRow(1, { rate_ratio: 1.2 }), vRow(2, { rate_ratio: 3 }), vRow(3)], faceTurns: [], turns })
  assert.deepEqual(out.map((x) => x.turn.turn_no), [1, 3])
  assert.equal(out[0].expression, null)
  assert.equal(standoutTurns({ vocalRows: [], faceTurns: [], turns }).length, 0)
})

test('kalimat suara: deskriptif, tanpa penilaian', () => {
  assert.equal(voiceSentence({ usable: true, rate_ratio: 1.3, pitch_ratio: 1.1, energy_ratio: null }), 'Pada giliran ini, kecepatan bicara 30% lebih cepat dari rata-rata sesi dan nada 10% lebih tinggi dari rata-rata sesi.')
  assert.equal(voiceSentence({ usable: true, rate_ratio: null, pitch_ratio: null, energy_ratio: 0.9 }), 'Pada giliran ini, kekuatan suara 10% lebih pelan dari rata-rata sesi.')
  assert.equal(voiceSentence({ usable: true, rate_ratio: 1.0, pitch_ratio: 1.1, energy_ratio: 0.98 }), 'Pada giliran ini, nada 10% lebih tinggi dari rata-rata sesi.') // yang sekitar rata-rata dilewati
  assert.equal(voiceSentence({ usable: true, rate_ratio: 1.0, pitch_ratio: 1.0, energy_ratio: 1.0 }), 'Pada giliran ini, kecepatan bicara sekitar sama dengan rata-rata sesi, nada sekitar sama dengan rata-rata sesi dan kekuatan suara sekitar sama dengan rata-rata sesi.')
  assert.equal(voiceSentence({ usable: false, rate_ratio: 1.3 }), null)
})

const kTurns = [1, 3, 5, 7].map((n) => cTurn(n, n * 1000))
const label = (n) => `K0${(n + 1) / 2}`

test('ringkasan suara: tertinggi dan terendah per ukuran, memakai persen', () => {
  const rows = [vRow(1, { rate_ratio: 1.0, pitch_ratio: 1.1 }), vRow(3, { rate_ratio: 1.3, pitch_ratio: 0.9 }), vRow(5, { rate_ratio: 0.7, pitch_ratio: 1.0 }), vRow(7, { rate_ratio: 1.0, pitch_ratio: 1.0 })]
  assert.deepEqual(voiceSummarySentences(rows, kTurns, 3, label), [
    'Kecepatan bicara paling tinggi di K02 (30% lebih cepat dari rata-rata sesi) dan paling rendah di K03 (30% lebih lambat).',
    'Nada suara paling tinggi di K01 (10% lebih tinggi dari rata-rata sesi) dan paling rendah di K02 (10% lebih rendah).',
  ]) // kekuatan: semua 1,0, tidak ada kalimat
  assert.ok(voiceSummarySentences(rows, kTurns, 3, label).every((x) => !x.includes('×')))
})

test('ringkasan suara: di bawah batas minimal giliran terukur, tidak tampil', () => {
  const rows = [vRow(1, { rate_ratio: 1.3 }), vRow(3, { rate_ratio: 0.7 })]
  assert.deepEqual(voiceSummarySentences(rows, kTurns, 3, label), []) // 2 giliran < 3
  assert.equal(voiceSummarySentences(rows, kTurns, 2, label).length, 1)
})

test('ringkasan suara: semua rasio sekitar 1,0 tidak menghasilkan kalimat', () => {
  const rows = [1, 3, 5].map((n, i) => vRow(n, { rate_ratio: [1.0, 1.02, 0.98][i], pitch_ratio: 1.0, energy_ratio: 1.01 }))
  assert.deepEqual(voiceSummarySentences(rows, kTurns, 3, label), [])
})

test('ringkasan suara: giliran tidak terukur dan nilai kosong diabaikan', () => {
  const rows = [vRow(1, { rate_ratio: 1.2 }), vRow(3, { rate_ratio: 0.8 }), vRow(5, { rate_ratio: 1.1 }), { turn_no: 7, usable: false, rate_ratio: 9 }, vRow(5, { rate_ratio: null })]
  const out = voiceSummarySentences(rows.slice(0, 4), kTurns, 3, label)
  assert.deepEqual(out, ['Kecepatan bicara paling tinggi di K01 (20% lebih cepat dari rata-rata sesi) dan paling rendah di K02 (20% lebih lambat).']) // 9 pada giliran tidak terukur tidak dihitung
})

test('ringkasan suara: hanya giliran konselor yang dihitung', () => {
  const turns = [cTurn(1, 0), { turn_no: 2, speaker: 'client', start_ms: 1000, content: 'x' }, cTurn(3, 2000), cTurn(5, 3000)]
  const rows = [vRow(1, { rate_ratio: 1.1 }), vRow(2, { rate_ratio: 3.0 }), vRow(3, { rate_ratio: 0.9 }), vRow(5, { rate_ratio: 1.0 })]
  const out = voiceSummarySentences(rows, turns, 3, label)
  assert.equal(out.length, 1)
  assert.match(out[0], /paling tinggi di K01 \(10% lebih cepat/) // 3,0 milik giliran klien tidak ikut
})

test('ringkasan suara: bahasa netral tanpa kata menilai', () => {
  const rows = [vRow(1, { rate_ratio: 1.4 }), vRow(3, { rate_ratio: 0.6 }), vRow(5, { rate_ratio: 1.0 })]
  const text = voiceSummarySentences(rows, kTurns, 3, label).join(' ')
  assert.doesNotMatch(text, /baik|buruk|terlalu|sebaiknya|empati|emosi|perasaan/i)
})

test('ringkasan suara: ujung yang membulat ke 1,0 tidak disebut', () => {
  const lowIsOne = [vRow(1, { pitch_ratio: 1.0 }), vRow(3, { pitch_ratio: 1.1 }), vRow(5, { pitch_ratio: 1.04 })] // terendah 1,0
  assert.deepEqual(voiceSummarySentences(lowIsOne, kTurns, 3, label), ['Nada suara paling tinggi di K02 (10% lebih tinggi dari rata-rata sesi).'])
  const highIsOne = [vRow(1, { pitch_ratio: 0.9 }), vRow(3, { pitch_ratio: 1.0 }), vRow(5, { pitch_ratio: 0.97 })] // tertinggi 1,0
  assert.deepEqual(voiceSummarySentences(highIsOne, kTurns, 3, label), ['Nada suara paling rendah di K01 (10% lebih rendah dari rata-rata sesi).'])
})

test('ringkasan suara: kedua ujung membulat ke 1,0 melewati ukuran itu; ukuran lain tetap tampil', () => {
  const rows = [vRow(1, { pitch_ratio: 0.96, rate_ratio: 1.3 }), vRow(3, { pitch_ratio: 1.04, rate_ratio: 0.8 }), vRow(5, { pitch_ratio: 1.0, rate_ratio: 1.0 })]
  assert.deepEqual(voiceSummarySentences(rows, kTurns, 3, label), ['Kecepatan bicara paling tinggi di K01 (30% lebih cepat dari rata-rata sesi) dan paling rendah di K02 (20% lebih lambat).'])
  const allOne = [vRow(1, { rate_ratio: 0.96 }), vRow(3, { rate_ratio: 1.04 }), vRow(5, { rate_ratio: 1.0 })]
  assert.deepEqual(voiceSummarySentences(allOne, kTurns, 3, label), []) // tidak ada ukuran tersisa: tidak ada kalimat
})

test('pembulatan satu desimal: batas 0,95 dan 1,04 masuk "sekitar 1"; 0,94 dan 1,05 tidak', () => {
  const sentence = (high, low) => voiceSummarySentences([vRow(1, { rate_ratio: high }), vRow(3, { rate_ratio: low }), vRow(5, { rate_ratio: 1.2 })], kTurns, 3, label)
  assert.deepEqual(sentence(1.04, 1.2).length, 1) // tertinggi 1,2 (K02, seri dengan K03); terendah 1,04 -> 1,0 dihilangkan
  assert.match(sentence(1.04, 1.2)[0], /paling tinggi di K02 \(20% lebih cepat dari rata-rata sesi\)\.$/) // seri di 1,2: giliran paling awal (K02)
  assert.match(voiceSummarySentences([vRow(1, { rate_ratio: 0.95 }), vRow(3, { rate_ratio: 1.3 }), vRow(5, { rate_ratio: 1.3 })], kTurns, 3, label)[0], /^Kecepatan bicara paling tinggi di K02 \(30% lebih cepat dari rata-rata sesi\)\.$/) // 0,95 -> 1,0
  assert.match(voiceSummarySentences([vRow(1, { rate_ratio: 0.94 }), vRow(3, { rate_ratio: 1.3 }), vRow(5, { rate_ratio: 1.3 })], kTurns, 3, label)[0], /dan paling rendah di K01 \(6% lebih lambat\)\.$/) // 0,94 -> 0,9 tetap disebut
  assert.match(voiceSummarySentences([vRow(1, { rate_ratio: 1.05 }), vRow(3, { rate_ratio: 0.8 }), vRow(5, { rate_ratio: 0.8 })], kTurns, 3, label)[0], /^Kecepatan bicara paling tinggi di K01 \(5% lebih cepat/) // 1,05 -> 1,1 tetap disebut
})

test('satu definisi "sekitar 1": voiceSentence dan ringkasan memakai pembulatan yang sama', () => {
  assert.equal(voiceSentence({ usable: true, rate_ratio: 0.95, pitch_ratio: 1.04, energy_ratio: 1.3 }), 'Pada giliran ini, kekuatan suara 30% lebih kuat dari rata-rata sesi.')
  assert.equal(voiceSentence({ usable: true, rate_ratio: 0.94, pitch_ratio: 1.05 }), 'Pada giliran ini, kecepatan bicara 6% lebih lambat dari rata-rata sesi dan nada 5% lebih tinggi dari rata-rata sesi.')
})

test('ringkasan suara di transkrip: memakai persen, melewati sekitar 1 kali, dan kosong bila semuanya sekitar 1', () => {
  const vocal = { turns: [
    { turn_no: 1, usable: true, rate_ratio: 1.0, pitch_ratio: 1.3, energy_ratio: 0.96 },
    { turn_no: 3, usable: true, rate_ratio: 1.02, pitch_ratio: 0.98, energy_ratio: 1.04 },
  ] }
  assert.deepEqual(voiceByTurn(vocal), { 1: 'nada 30% lebih tinggi dari rata-rata sesi' })
})
