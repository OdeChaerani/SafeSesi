import assert from 'node:assert/strict'
import { test } from 'node:test'
import { matchesAttemptFilter, numberSessions, summarizeAttempts } from '../src/utils/sessionNumbers.js'

const SHORT = 300
// Terbaru dulu. Percobaan 1: dua sesi (2 + 6 menit), percobaan 2: satu sesi 1 menit yang belum dinilai.
const list = numberSessions([
  { id: 3, parent_session_id: null, duration_seconds: 60, status: 'completed', evaluation_status: 'none' },
  { id: 2, parent_session_id: 1, duration_seconds: 360, status: 'completed', evaluation_status: 'completed' },
  { id: 1, parent_session_id: null, duration_seconds: 120, status: 'completed', evaluation_status: 'completed' },
])

test('summarizeAttempts: satu entri per percobaan, terbaru dulu, durasi dijumlahkan', () => {
  const entries = summarizeAttempts(list)
  assert.deepEqual(entries.map((e) => [e.attempt, e.seconds, e.latest.id]), [[2, 60, 3], [1, 480, 2]])
})

test('matchesAttemptFilter: durasi mengikuti batas sesi pendek, penilaian mengikuti sesi terakhir', () => {
  const [second, first] = summarizeAttempts(list)
  assert.equal(matchesAttemptFilter(first, 'long', SHORT), true)
  assert.equal(matchesAttemptFilter(second, 'long', SHORT), false)
  assert.equal(matchesAttemptFilter(second, 'short', SHORT), true)
  assert.equal(matchesAttemptFilter(first, 'graded', SHORT), true)
  assert.equal(matchesAttemptFilter(second, 'ungraded', SHORT), true)
  assert.equal(matchesAttemptFilter(second, 'all', SHORT), true)
  // Tepat 5 menit termasuk pendek, sama dengan aturan "5 menit atau kurang" di evaluasi.
  assert.equal(matchesAttemptFilter({ seconds: 300, latest: first.latest }, 'short', SHORT), true)
})
