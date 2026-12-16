import { readFile } from 'node:fs/promises'
import { xlsxToText } from '../src/utils/xlsx.js'
import assert from 'node:assert/strict'
import test from 'node:test'
import { linksToCsv, parseBulkUsers, toPayload, matchPhotos } from '../src/utils/bulkUsers.js'

test('membaca tempelan Excel (tab) dan melewati baris judul serta baris kosong', () => {
  const rows = parseBulkUsers('Nama\tEmail\tPeran\tNPM atau NIP\n\nAni\tani@s.ac.id\tmahasiswa\tDEV1\nBudi\tbudi@s.ac.id\tDosen\tNIP2\n')
  assert.equal(rows.length, 2)
  assert.deepEqual(rows.map((r) => [r.name, r.role, r.npm, r.nip]), [['Ani', 'student', 'DEV1', ''], ['Budi', 'lecturer', '', 'NIP2']])
  assert.ok(rows.every((r) => r.problems.length === 0))
  assert.equal(rows[0].line, 3)
})

test('koma, titik koma, dan tanda kutip ganda dihormati', () => {
  const [a, b] = parseBulkUsers('"Ani, S.Psi",ani@s.ac.id,mahasiswa,DEV1\nBudi;budi@s.ac.id;dosen;NIP2')
  assert.equal(a.name, 'Ani, S.Psi')
  assert.equal(b.nip, 'NIP2')
})

test('masalah per baris ditandai, termasuk data ganda di dalam berkas', () => {
  const rows = parseBulkUsers([
    'Ani,ani@s.ac.id,mahasiswa,DEV 1',
    'Ani Dua,ANI@s.ac.id,mahasiswa,DEV2',
    'Budi,budi@s.ac.id,mahasiswa,dev1',
    'Citra,bukan-email,dosen,',
    ',d@s.ac.id,tukang,X',
    'Eka,e@s.ac.id,mahasiswa,',
    'Fani,f@s.ac.id,mahasiswa,,Kampus Fiktif',
  ].join('\n'))
  assert.deepEqual(rows[0].problems, [])
  assert.match(rows[1].problems.join(' '), /Email sama dengan baris 1/)
  assert.match(rows[2].problems.join(' '), /NPM sama dengan baris 1/)
  assert.match(rows[3].problems.join(' '), /Format email.*NIP belum diisi/)
  assert.match(rows[4].problems.join(' '), /Nama belum diisi.*Peran harus/)
  assert.match(rows[5].problems.join(' '), /Isi NPM/)
  assert.deepEqual(rows[6].problems, [])
})

test('isi permintaan hanya memuat isian milik perannya', () => {
  const [student, lecturer, external] = parseBulkUsers('A,a@s.ac.id,mahasiswa,DEV1\nB,b@s.ac.id,dosen,NIP1\nC,c@s.ac.id,mahasiswa,,Kampus')
  assert.deepEqual(toPayload(student), { name: 'A', email: 'a@s.ac.id', role: 'student', npm: 'DEV1' })
  assert.deepEqual(toPayload(lecturer), { name: 'B', email: 'b@s.ac.id', role: 'lecturer', nip: 'NIP1' })
  assert.deepEqual(toPayload(external), { name: 'C', email: 'c@s.ac.id', role: 'student', asal_institusi: 'Kampus' })
})

test('CSV tautan: sel dikutip dan rumus Excel dinetralkan', () => {
  const csv = linksToCsv([{ name: '=HYPERLINK("x")', email: 'a@s.ac.id', role: 'Mahasiswa', url: 'http://x/aktivasi#token=abc', expiresAt: '2026-12-20' }])
  const [header, line] = csv.split('\r\n')
  assert.equal(header, 'Nama,Email,Peran,Tautan aktivasi,Berlaku sampai')
  assert.ok(line.startsWith('"\'=HYPERLINK(""x"")",a@s.ac.id'))
})

test('foto dicocokkan lewat nama berkas NPM, NIP, atau email', () => {
  const rows = parseBulkUsers('Ani,Ani@k.ac.id,mahasiswa,2201 0010\nBudi,budi@k.ac.id,dosen,1980')
  const files = ['22010010.jpg', 'BUDI@k.ac.id.png', 'liburan.png'].map((name) => ({ name }))
  const { matched, unmatched } = matchPhotos(rows, files)
  assert.deepEqual(matched.map(([email, file]) => [email, file.name]), [['ani@k.ac.id', '22010010.jpg'], ['budi@k.ac.id', 'BUDI@k.ac.id.png']])
  assert.deepEqual(unmatched, ['liburan.png'])
})

test('NPM yang sudah jadi angka ilmiah oleh Excel ditolak', () => {
  const [row] = parseBulkUsers('Ani;ani@k.ac.id;mahasiswa;2,201E+11')
  assert.match(row.problems.join(' '), /rusak oleh Excel/)
})

test('contoh Excel yang diunduh terbaca oleh pembaca xlsx dan pengurai akun', async () => {
  const bytes = await readFile(new URL('../public/contoh-akun.xlsx', import.meta.url))
  const [row, ...rest] = parseBulkUsers(await xlsxToText(new Blob([bytes])))
  assert.equal(rest.length, 0)
  assert.deepEqual([row.name, row.email, row.role, row.npm, row.problems], ['Ani Lestari', 'ani@kampus.ac.id', 'student', '220100100001', []])
})
