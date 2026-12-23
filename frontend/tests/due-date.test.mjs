import assert from 'node:assert/strict'
import test from 'node:test'
import { dueDays, formatRemaining, hasDueAfter, isFinished, isLate, isOverdue, isLocked, isPastDue, nearestDue, pendingByDue, sortByDue } from '../src/utils/dueDate.js'

const NOW = Date.parse('2026-12-03T12:00:00Z')
const at = (offsetMs, extra = {}) => ({ due_at: new Date(NOW + offsetMs).toISOString(), completed_attempts: 0, ...extra })
const HOUR = 3_600_000

test('tanpa tenggat tidak pernah lewat, terlambat, atau terkunci', () => {
  const item = { due_at: null, lock_after_due: false, completed_attempts: 0 }
  assert.equal(isPastDue(item, NOW), false)
  assert.equal(isLate(item, NOW), false)
  assert.equal(isLocked(item, NOW), false)
})

test('terkunci hanya bila tenggat lewat dan dosen memilih kunci', () => {
  assert.equal(isLocked(at(-HOUR, { lock_after_due: true }), NOW), true)
  assert.equal(isLocked(at(-HOUR, { lock_after_due: false }), NOW), false)
  assert.equal(isLocked(at(HOUR, { lock_after_due: true }), NOW), false)
})

test('latihan yang sudah selesai tidak berlabel terlambat', () => {
  assert.equal(isLate(at(-HOUR), NOW), true)
  assert.equal(isLate(at(-HOUR, { completed_attempts: 1 }), NOW), false)
})

test('tenggat terdekat: yang belum lewat dan belum selesai saja', () => {
  const items = [at(-HOUR, { id: 1 }), at(5 * HOUR, { id: 2 }), at(2 * HOUR, { id: 3 }), at(HOUR, { id: 4, completed_attempts: 1 }), { id: 5, due_at: null }]
  assert.equal(nearestDue(items, NOW).id, 3)
  assert.equal(nearestDue([items[0], items[3]], NOW), null)
})

test('sisa waktu dalam hari, jam, atau menit', () => {
  assert.equal(formatRemaining(new Date(NOW + 3 * 24 * HOUR + HOUR).toISOString(), NOW), '3 hari lagi')
  assert.equal(formatRemaining(new Date(NOW + 5 * HOUR).toISOString(), NOW), '5 jam lagi')
  assert.equal(formatRemaining(new Date(NOW + 20 * 60_000).toISOString(), NOW), '20 menit lagi')
})

test('latihan beranda: belum selesai, urut tenggat, terkunci paling bawah', () => {
  const now = Date.parse('2030-01-10T00:00:00Z')
  const item = (id, due_at, extra = {}) => ({ id, due_at, completed_attempts: 0, ...extra })
  const sorted = pendingByDue([
    item('tanpa', null),
    item('terkunci', '2030-01-01T00:00:00Z', { lock_after_due: true }),
    item('nanti', '2030-01-20T00:00:00Z'),
    item('selesai', '2030-01-11T00:00:00Z', { completed_attempts: 1 }),
    item('terlambat', '2030-01-05T00:00:00Z'),
    item('besok', '2030-01-11T00:00:00Z'),
  ], now)
  assert.deepEqual(sorted.map((s) => s.id), ['terlambat', 'besok', 'nanti', 'tanpa', 'terkunci'])
})

test('jadwal tenggat dikelompokkan menurut tanggal WIB mulai hari ini', () => {
  // NOW = 3 Des 19.00 WIB; +6 jam = 4 Des 01.00 WIB walau masih 3 Des di UTC.
  const days = dueDays([at(HOUR), at(6 * HOUR), at(-48 * HOUR), { due_at: null }], NOW, 3)
  assert.deepEqual(days.map((d) => [d.date, d.items.length]), [['2026-12-03', 1], ['2026-12-04', 1], ['2026-12-05', 0]])
})

test('tombol berikutnya aktif hanya bila ada tenggat setelah rentang (tanggal WIB)', () => {
  const items = [at(6 * HOUR), { due_at: null }] // 4 Des WIB
  assert.equal(hasDueAfter(items, '2026-12-03'), true)
  assert.equal(hasDueAfter(items, '2026-12-04'), false)
})

test('sortByDue: dekat dan jauh, lalu yang lewat, lalu tanpa tenggat', () => {
  const items = [{ due_at: null }, at(-HOUR), at(5 * HOUR), at(HOUR)]
  const [none, past, far, near] = items
  assert.deepEqual(sortByDue(items, 'dekat', 'due_at', NOW), [near, far, past, none])
  assert.deepEqual(sortByDue(items, 'jauh', 'due_at', NOW), [far, near, past, none])
  assert.equal(sortByDue(items, '', 'due_at', NOW), items)
})

test('latihan kelas selesai bila percobaan dan sesi yang ditetapkan sudah terpakai', () => {
  const base = { max_attempts: 1, required_sessions: 1, attempts_used: 1, completed_attempts: 1, active_session_id: null }
  assert.equal(isFinished(base), true)
  assert.equal(isFinished({ ...base, max_attempts: 2 }), false)
  assert.equal(isFinished({ ...base, required_sessions: 2 }), false, 'masih ada sesi lanjutan')
  assert.equal(isFinished({ ...base, active_session_id: 9 }), false, 'sesi masih berjalan')
  assert.equal(isFinished({ ...base, max_attempts: null }), false, 'latihan mandiri tidak dibatasi')
})

test('terlambat bila tenggat lewat dan sesi yang diminta belum lengkap', () => {
  const past = { due_at: new Date(NOW - HOUR).toISOString(), required_sessions: 2 }
  assert.equal(isOverdue({ ...past, completed_attempts: 0 }, NOW), true)
  assert.equal(isOverdue({ ...past, completed_attempts: 1 }, NOW), true, '1 dari 2 sesi')
  assert.equal(isOverdue({ ...past, completed_attempts: 2 }, NOW), false)
  assert.equal(isOverdue({ ...past, required_sessions: null, completed_attempts: 1 }, NOW), false, 'bawaan 1 sesi')
  assert.equal(isOverdue({ due_at: new Date(NOW + HOUR).toISOString(), completed_attempts: 0 }, NOW), false, 'belum lewat')
})
