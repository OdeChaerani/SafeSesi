import assert from 'node:assert/strict'
import test from 'node:test'
import { activityRows, completedStudents, EVALUATION_LABELS, filterActivityRows, formatMeasure, weekDelta } from '../src/utils/lecturer.js'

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
  id, student_id: studentId, student_name: `Mhs ${studentId}`, student_npm: `NPM${studentId}`,
  evaluation_status: 'completed', reviewed_by_me: false, ...extra,
})
const students = [student(1, 'completed'), student(2, 'in_progress'), student(3, 'not_started')]
const sessions = [session(10, 1), session(11, 1, { reviewed_by_me: true }), session(12, 9, { evaluation_status: 'failed' })]
const rows = activityRows(students, 1, sessions)

test('tiap sesi selesai satu baris, mahasiswa lain tetap tampil dengan statusnya', () => {
  assert.deepEqual(rows.map((r) => [r.key, r.status]), [
    ['s10', 'completed'], ['s11', 'completed'], ['m2', 'in_progress'], ['m3', 'not_started'], ['s12', 'completed'],
  ])
  assert.equal(rows.at(-1).leftClass, true)
  assert.equal(completedStudents(students, 1), 1)
})

test('filter dan pencarian daftar mahasiswa pada latihan', () => {
  const keys = (search, filter) => filterActivityRows(rows, search, filter).map((r) => r.key)
  assert.deepEqual(keys('', 'pending'), ['s10', 's12'])
  assert.deepEqual(keys('', 'incomplete'), ['s12'])
  assert.deepEqual(keys('', 'not_started'), ['m3'])
  assert.deepEqual(keys('npm2', ''), ['m2'])
  assert.deepEqual(keys('mhs 1', 'pending'), ['s10'])
})
