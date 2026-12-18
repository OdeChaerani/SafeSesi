import assert from 'node:assert/strict'
import test from 'node:test'
import { splitManualRefs } from '../src/utils/evaluationView.js'

test('rujukan bagian manual dipisah tanpa kurung', () => {
  assert.deepEqual(splitManualRefs('Refleksi sederhana (E.4.e.1).'), ['Refleksi sederhana ', 'E.4.e.1', '.'])
})

test('beberapa bagian dalam satu kurung dan tanpa kurung', () => {
  assert.deepEqual(splitManualRefs('Q (E.4.d, E.4.f.3) lalu E.1.a berlaku'), ['Q ', 'E.4.d, E.4.f.3', ' lalu ', 'E.1.a', ' berlaku'])
})

test('teks tanpa rujukan tidak berubah', () => {
  assert.deepEqual(splitManualRefs('Tidak ada rujukan di sini, e.g. contoh.'), ['Tidak ada rujukan di sini, e.g. contoh.'])
})
