import assert from 'node:assert/strict'
import test from 'node:test'
import { buildExpressionCues, expressionAtTime } from '../src/utils/expressionCues.js'

test('memetakan beberapa segmen kalimat ke jadwal ms dari charEndMs', () => {
  // "Halo. Saya sedih." (17 karakter)
  // seg 0: [0, 5) "happy", seg 1: [6, 17) "sad"
  const charEndMs = [
    60, 120, 180, 240, 300, // "Halo."
    340,                    // " "
    420, 500, 580, 660,     // "Saya"
    700,                    // " "
    780, 860, 940, 1020, 1100, 1200, // "sedih."
  ]
  const segs = [
    { start_char: 0, end_char: 5, expression: 'happy' },
    { start_char: 6, end_char: 17, expression: 'sad' },
  ]
  const cues = buildExpressionCues(segs, charEndMs, 1300)
  assert.deepEqual(cues, [
    { startMs: 0, endMs: 300, expression: 'happy' },
    { startMs: 340, endMs: 1300, expression: 'sad' },
  ])
  assert.equal(expressionAtTime(cues, 0), 'happy')
  assert.equal(expressionAtTime(cues, 299), 'happy')
  assert.equal(expressionAtTime(cues, 340), 'sad')
  assert.equal(expressionAtTime(cues, 1299), 'sad')
  assert.equal(expressionAtTime(cues, 1500), 'sad')
})

test('menggabungkan segmen berurutan yang berlabel sama', () => {
  const charEndMs = [100, 200, 250, 350, 450, 500, 600, 700]
  const segs = [
    { start_char: 0, end_char: 2, expression: 'sad' },
    { start_char: 3, end_char: 5, expression: 'sad' },
    { start_char: 6, end_char: 8, expression: 'anxious' },
  ]
  const cues = buildExpressionCues(segs, charEndMs, 700)
  assert.deepEqual(cues, [
    { startMs: 0, endMs: 450, expression: 'sad' },
    { startMs: 500, endMs: 700, expression: 'anxious' },
  ])
})

test('tanpa charEndMs (kosong): memakai label segmen pertama sejak suara mulai', () => {
  const segs = [
    { start_char: 0, end_char: 5, expression: 'anxious' },
    { start_char: 6, end_char: 12, expression: 'tense' },
  ]
  const cues = buildExpressionCues(segs, [], 2400)
  assert.deepEqual(cues, [{ startMs: 0, endMs: 2400, expression: 'anxious' }])
  assert.equal(expressionAtTime(cues, 100), 'anxious')
  assert.equal(expressionAtTime(cues, 2300), 'anxious')
})

test('segmen sangat pendek dan nol-durasi tetap aman dan berurutan', () => {
  // Misalnya kata 1 huruf/tanda baca dengan timestamp sama (endMs == startMs)
  const charEndMs = [100, 100, 100, 250, 400]
  const segs = [
    { start_char: 0, end_char: 1, expression: 'neutral' },
    { start_char: 1, end_char: 2, expression: 'happy' }, // 0ms
    { start_char: 3, end_char: 5, expression: 'tense' },
  ]
  const cues = buildExpressionCues(segs, charEndMs, 400)
  assert.equal(cues.length, 3)
  assert.ok(cues[0].startMs <= cues[0].endMs)
  assert.ok(cues[1].startMs <= cues[1].endMs)
  assert.ok(cues[2].startMs <= cues[2].endMs)
  assert.equal(expressionAtTime(cues, 50), 'neutral')
  assert.equal(expressionAtTime(cues, 150), 'tense')
})

test('segmen kosong jatuh ke fallbackExpression', () => {
  const cues = buildExpressionCues([], [100, 200], 500, 'sad')
  assert.deepEqual(cues, [{ startMs: 0, endMs: 500, expression: 'sad' }])
  assert.equal(expressionAtTime([], 100), null)
})
