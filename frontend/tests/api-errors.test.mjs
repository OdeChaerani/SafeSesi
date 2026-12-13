import assert from 'node:assert/strict'
import test from 'node:test'
import { friendlyDetail, statusMessage, validationMessage } from '../src/utils/apiErrors.js'

test('kode status tanpa pesan jadi kalimat umum', () => {
  assert.match(statusMessage(500), /gangguan di server/)
  assert.match(statusMessage(503), /gangguan di server/)
  assert.match(statusMessage(404), /tidak ditemukan/)
  assert.match(statusMessage(403), /izin/)
  assert.match(statusMessage(429), /Terlalu banyak/)
  assert.match(statusMessage(418), /tidak dapat diproses/)
})

test('pesan buatan aplikasi dipakai apa adanya, teks bawaan kerangka diganti', () => {
  assert.equal(friendlyDetail('Batas percobaan latihan ini sudah habis.', 403), 'Batas percobaan latihan ini sudah habis.')
  assert.match(friendlyDetail('Not Found', 404), /tidak ditemukan/)
  assert.match(friendlyDetail('Internal Server Error', 500), /gangguan di server/)
  assert.match(friendlyDetail(undefined, 500), /gangguan di server/)
  assert.match(friendlyDetail('   ', 502), /gangguan di server/)
})

test('galat validasi bawaan dipetakan, pesan validator buatan sendiri dipertahankan', () => {
  assert.equal(validationMessage({ type: 'value_error', msg: 'Value error, Tenggat harus di masa depan.' }), 'Tenggat harus di masa depan.')
  assert.equal(validationMessage({ type: 'missing', msg: 'Field required' }), 'Ada isian yang belum diisi.')
  assert.equal(validationMessage({ type: 'string_too_short', msg: 'String should have at least 1 character', ctx: { min_length: 1 } }), 'Isian tidak boleh kosong.')
  assert.equal(validationMessage({ type: 'string_too_short', ctx: { min_length: 8 } }), 'Isian minimal 8 karakter.')
  assert.equal(validationMessage({ type: 'string_too_long', ctx: { max_length: 500 } }), 'Isian maksimal 500 karakter.')
  assert.equal(validationMessage({ type: 'greater_than_equal', msg: 'Input should be greater than or equal to 1' }), 'Angka di luar batas yang diizinkan.')
  assert.equal(validationMessage({ type: 'int_parsing', msg: 'Input should be a valid integer' }), 'Isian harus berupa angka.')
  assert.equal(validationMessage({ type: 'datetime_from_date_parsing' }), 'Tanggal atau waktu tidak valid.')
  assert.equal(validationMessage({ type: 'literal_error' }), 'Pilihan tidak valid.')
  assert.equal(validationMessage({ type: 'something_new', msg: 'English text' }), 'Isian tidak valid.')
  assert.equal(validationMessage(null), 'Isian tidak valid.')
})
