import assert from 'node:assert/strict'
import test from 'node:test'
import { activityStudents, completedStudents, EVALUATION_LABELS, filterActivityStudents, formatMeasure, gradingSummary, overrideReasons, weekDelta } from '../src/utils/lecturer.js'

test('semua status evaluasi punya label', () => {
  for (const status of ['none', 'running', 'completed', 'failed']) assert.ok(EVALUATION_LABELS[status].text)
})

test('ukuran yang tidak ada ditampilkan "-", nol tetap nol', () => {
  assert.equal(formatMeasure(null), '-')
  assert.equal(formatMeasure(undefined, '%'), '-')
  assert.equal(formatMeasure(0, '%'), '0%')
  assert.equal(formatMeasure(1.5), '1,5')
})

test('selisih dengan 7 hari sebelumnya', () => {
  assert.equal(weekDelta(5, 2), 'naik 3 dari 7 hari sebelumnya')
  assert.equal(weekDelta(1, 4), 'turun 3 dari 7 hari sebelumnya')
  assert.equal(weekDelta(2, 2), 'sama dengan 7 hari sebelumnya')
})

const student = (id, status) => ({ user_id: id, name: `Mhs ${id}`, npm: `NPM${id}`, progress: [{ scenario_id: 1, status }] })
const session = (id, studentId, extra = {}) => ({
  id, student_id: studentId, student_name: `Mhs ${studentId}`, student_npm: `NPM${studentId}`, parent_session_id: null,
  evaluation_status: 'completed', reviewed_by_me: false, my_score: null, score_average: null, reviewer_count: 0, ...extra,
})
const students = [student(1, 'completed'), student(2, 'in_progress'), student(3, 'not_started')]
const scenario = { id: 1, required_sessions: 2 }
// Terbaru dulu. Mahasiswa 1: percobaan 1 = sesi 10 + lanjutan 11 (dinilai), percobaan 2 = sesi 12 saja. Mahasiswa 9 sudah keluar kelas.
const sessions = [
  session(12, 1),
  session(11, 1, { parent_session_id: 10, reviewed_by_me: true, my_score: 80, score_average: 85, reviewer_count: 2 }),
  session(10, 1),
  session(20, 9, { evaluation_status: 'failed' }),
]
const entries = activityStudents(students, scenario, sessions)
const byId = (id) => entries.find((e) => e.studentId === id)

test('satu entri per mahasiswa, yang belum selesai tetap tampil dengan statusnya, yang keluar kelas ditandai', () => {
  assert.deepEqual(entries.map((e) => [e.studentId, e.status]), [[1, 'completed'], [2, 'in_progress'], [3, 'not_started'], [9, 'completed']])
  assert.equal(byId(9).leftClass, true)
  assert.equal(completedStudents(students, 1), 1)
})

test('sesi dikelompokkan per percobaan, terbaru dulu, dan lengkap bila jumlah sesinya mencapai batas dosen', () => {
  const { attempts } = byId(1)
  assert.deepEqual(attempts.map((a) => [a.attempt, a.sessions.map((x) => x.id), a.complete, a.graded]), [[2, [12], false, false], [1, [10, 11], true, true]])
  assert.deepEqual(attempts[1].sessions.map((x) => x.number), [1, 2])
  assert.equal(byId(2).attempts.length, 0)
})

test('nilai dosen ini dan rata-rata semua dosen per mahasiswa', () => {
  assert.equal(byId(1).myScore, 80)
  assert.equal(byId(1).gradedSessionId, 11)
  assert.equal(byId(1).average, 85)
  assert.equal(byId(9).myScore, null)
  assert.equal(byId(9).average, null)
})

test('ringkasan penilaian dihitung dari mahasiswa yang punya sesi', () => {
  assert.deepEqual(gradingSummary(entries), { graded: 1, total: 2, average: 80 })
  assert.deepEqual(gradingSummary([]), { graded: 0, total: 0, average: null })
})

test('filter dan pencarian daftar mahasiswa pada latihan', () => {
  const ids = (search, filter) => filterActivityStudents(entries, search, filter).map((e) => e.studentId)
  assert.deepEqual(ids('', 'pending'), [9]) // mahasiswa 1 sudah dinilai lewat salah satu sesinya
  assert.deepEqual(ids('', 'incomplete'), [9])
  assert.deepEqual(ids('', 'not_started'), [3])
  assert.deepEqual(ids('npm2', ''), [2])
  assert.deepEqual(ids('mhs 1', 'completed'), [1])
})

test('pengaturan khusus hanya ditawarkan saat tenggat lewat atau percobaan habis', () => {
  const now = new Date('2026-12-15T00:00:00Z').getTime()
  const open = { ...scenario, max_attempts: 2, due_at: '2026-12-20T00:00:00Z' }
  const late = { ...open, due_at: '2026-12-10T00:00:00Z' }
  const twoAttempts = byId(1) // 2 percobaan pada data uji di atas
  const none = byId(2)
  assert.deepEqual(overrideReasons(none, open, undefined, now), [])
  assert.deepEqual(overrideReasons(none, late, undefined, now), ['Tenggat sudah lewat'])
  assert.deepEqual(overrideReasons(twoAttempts, open, undefined, now), ['Percobaan habis (2 dari 2)'])
  assert.deepEqual(overrideReasons(twoAttempts, late, undefined, now), ['Tenggat sudah lewat', 'Percobaan habis (2 dari 2)'])
  assert.deepEqual(overrideReasons(twoAttempts, { ...open, max_attempts: 3 }, undefined, now), [])
})

test('pengaturan khusus yang sudah ada menggantikan aturan kelas saat menilai hambatan', () => {
  const now = new Date('2026-12-15T00:00:00Z').getTime()
  const late = { ...scenario, max_attempts: 2, due_at: '2026-12-10T00:00:00Z' }
  const none = byId(2)
  assert.deepEqual(overrideReasons(none, late, { due_at: '2026-12-30T00:00:00Z', max_attempts: 5 }, now), [])
  assert.deepEqual(overrideReasons(byId(1), late, { max_attempts: 5, due_at: null }, now), ['Tenggat sudah lewat'])
  assert.deepEqual(overrideReasons(byId(9), late, undefined, now), []) // mahasiswa yang sudah keluar kelas
})
