import assert from 'node:assert/strict'
import test from 'node:test'
import { toCsv, toXlsx } from '../src/utils/exportTable.js'
import { buildRecapTable } from '../src/utils/recapTable.js'
import { xlsxToText } from '../src/utils/xlsx.js'

const table = { header: ['Nama', 'Nilai'], rows: [['Ani; "Bu"', 85.5], ['=HYPERLINK("x")', ''], ['Budi', 90]] }

test('CSV: BOM, titik koma, koma desimal, kutip, dan penjaga rumus', () => {
  const csv = toCsv(table)
  assert.ok(csv.startsWith('\uFEFFNama;Nilai\r\n'))
  assert.match(csv, /"Ani; ""Bu""";85,5\r\n/)
  assert.match(csv, /"'=HYPERLINK\(""x""\)";\r\n/) // diawali kutip agar bukan rumus
  assert.match(csv, /Budi;90\r\n$/)
})

test('XLSX: terbaca kembali oleh pembaca xlsx aplikasi (angka tetap angka)', async () => {
  const text = await xlsxToText(toXlsx(table))
  assert.deepEqual(text.split('\n').map((line) => line.split('\t')), [
    ['Nama', 'Nilai'],
    ['"Ani; ""Bu"""', '85.5'],
    ['"=HYPERLINK(""x"")"'], // teks biasa di XLSX, bukan rumus
    ['Budi', '90'],
  ])
})

const recap = {
  class_name: 'Konseling Klinis',
  academic_year: '2026/2027',
  scenarios: [{ id: 1, title: 'A' }, { id: 2, title: 'B' }],
  reviewers: [{ id: 7, name: 'Dosen Satu' }, { id: 8, name: 'Dosen Dua' }],
  students: [
    { user_id: 1, name: 'Ani', npm: '123', average: 85.5, cells: [
      { scenario_id: 1, status: 'completed', session_count: 1, average: 85.5, scores: [{ reviewer_id: 7, score: 80 }, { reviewer_id: 8, score: 91 }] },
      { scenario_id: 2, status: 'in_progress', session_count: 1, average: null, scores: [] },
    ] },
    { user_id: 2, name: 'Budi', npm: null, average: null, cells: [
      { scenario_id: 1, status: 'not_started', session_count: 0, average: null, scores: [] },
      { scenario_id: 2, status: 'not_started', session_count: 0, average: null, scores: [] },
    ] },
  ],
}

test('XLSX dengan kop: SafeSesi, judul, keterangan, tabel, lalu keterangan akhir', async () => {
  const text = await xlsxToText(toXlsx(table, { title: 'Rekap nilai kelas', subtitle: 'Kelas A' }))
  const lines = text.split('\n').map((line) => line.split('\t')[0])
  assert.deepEqual(lines.slice(0, 5), ['SafeSesi', 'Rekap nilai kelas', 'Kelas A', '', 'Nama'])
  assert.match(lines.at(-1), /dibuat otomatis oleh SafeSesi/)
})

test('rekap kelas: satu kolom nilai per latihan dan rata-rata; yang belum dinilai kosong, bukan 0', () => {
  const { header, rows } = buildRecapTable(recap)
  assert.deepEqual(header, ['No', 'Nama', 'NPM', 'Latihan 1: A - Nilai', 'Latihan 2: B - Nilai', 'Rata-rata keseluruhan'])
  assert.deepEqual(rows, [[1, 'Ani', '123', 85.5, '', 85.5], [2, 'Budi', '', '', '', '']])
})

test('rekap kelas rinci: kolom tiap dosen yang menilai di latihan itu saja', () => {
  const { header, rows } = buildRecapTable(recap, { detail: true })
  assert.deepEqual(header.slice(3), [
    'Latihan 1: A - Dosen Dua', 'Latihan 1: A - Dosen Satu', 'Latihan 1: A - Rata-rata', 'Latihan 2: B - Rata-rata', 'Rata-rata keseluruhan',
  ])
  assert.deepEqual(rows[0].slice(3), [91, 80, 85.5, '', 85.5])
})

test('rekap satu latihan: nomor mengikuti urutan di kelas dan tanpa rata-rata keseluruhan', () => {
  const { header, rows, filename } = buildRecapTable(recap, { scenarioId: 2 })
  assert.deepEqual(header, ['No', 'Nama', 'NPM', 'Nilai'])
  assert.deepEqual(rows[0], [1, 'Ani', '123', ''])
  assert.match(filename, /^rekap-nilai-konseling-klinis-b-\d{4}-\d{2}-\d{2}$/)
})
