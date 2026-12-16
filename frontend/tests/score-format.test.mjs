import assert from 'node:assert/strict'
import test from 'node:test'
import { formatScore } from '../src/utils/format.js'

test('nilai bulat tampil tanpa desimal', () => {
  assert.equal(formatScore(85), '85')
  assert.equal(formatScore(0), '0')
  assert.equal(formatScore(100), '100')
})

test('rata-rata pecahan memakai koma desimal satu angka', () => {
  assert.equal(formatScore(80.5), '80,5')
  assert.equal(formatScore(72.3), '72,3')
})
