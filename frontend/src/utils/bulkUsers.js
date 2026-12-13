// Tambah akun massal: urai teks tempelan atau berkas CSV menjadi baris akun, periksa di sisi peramban,
// dan susun CSV tautan aktivasi. Pemeriksaan di sini hanya untuk pratinjau; backend tetap yang menolak.

export const BULK_LIMIT = 200 // sama dengan batas di backend (schemas/admin.py)

const ROLE_WORDS = { mahasiswa: 'student', student: 'student', dosen: 'lecturer', lecturer: 'lecturer' }
const HEADER_WORDS = ['nama', 'name']
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const SCIENTIFIC = /^\d+([.,]\d+)?e\+?\d+$/i
const squash = (text) => text.replace(/\s/g, '').toLowerCase()

// Satu baris dipecah di tab (hasil salin dari Excel), titik koma, atau koma; tanda kutip ganda dihormati.
function splitLine(line) {
  const delimiter = line.includes('\t') ? '\t' : line.includes(';') ? ';' : ','
  const cells = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i]
    if (ch === '"') {
      if (quoted && line[i + 1] === '"') { cell += '"'; i += 1 } else quoted = !quoted
    } else if (ch === delimiter && !quoted) {
      cells.push(cell.trim())
      cell = ''
    } else cell += ch
  }
  cells.push(cell.trim())
  return cells
}

/**
 * Kolom: nama, email, peran (mahasiswa atau dosen), NPM atau NIP, asal institusi (opsional, mahasiswa tanpa NPM).
 * Baris judul (kolom pertama "nama") dan baris kosong dilewati. Hasil: [{ line, name, email, role, npm, nip, asal_institusi, problems }].
 */
export function parseBulkUsers(text) {
  const rows = []
  text.split(/\r?\n/).forEach((raw, index) => {
    if (!raw.trim()) return
    const [name = '', email = '', roleWord = '', id = '', institution = ''] = splitLine(raw)
    if (rows.length === 0 && HEADER_WORDS.includes(name.toLowerCase())) return
    const role = ROLE_WORDS[roleWord.toLowerCase()] ?? null
    const row = { line: index + 1, name, email, role, roleWord, npm: '', nip: '', asal_institusi: '', problems: [] }
    if (role === 'student') { row.npm = id; row.asal_institusi = institution }
    if (role === 'lecturer') row.nip = id
    rows.push(row)
  })
  return markProblems(rows)
}

function markProblems(rows) {
  const seen = { email: new Map(), npm: new Map(), nip: new Map() }
  for (const row of rows) {
    const { problems } = row
    if (!row.name) problems.push('Nama belum diisi.')
    if (!row.email) problems.push('Email belum diisi.')
    else if (!EMAIL_PATTERN.test(row.email)) problems.push('Format email tidak valid.')
    if (!row.role) problems.push('Peran harus mahasiswa atau dosen.')
    if (row.role === 'student' && !squash(row.npm) && !row.asal_institusi.trim()) problems.push('Isi NPM, atau asal institusi bagi mahasiswa luar.')
    if (row.role === 'lecturer' && !squash(row.nip)) problems.push('NIP belum diisi.')
    // Excel mengubah angka panjang jadi bentuk ilmiah (2,20E+11) dan digit aslinya hilang.
    if (SCIENTIFIC.test(squash(row.npm || row.nip))) problems.push('NPM/NIP rusak oleh Excel. Ubah format kolomnya jadi Teks, lalu isi ulang.')
    for (const [field, value] of [['email', row.email.toLowerCase()], ['npm', squash(row.npm)], ['nip', squash(row.nip)]]) {
      if (!value) continue
      if (seen[field].has(value)) problems.push(`${field === 'email' ? 'Email' : field.toUpperCase()} sama dengan baris ${seen[field].get(value)}.`)
      else seen[field].set(value, row.line)
    }
  }
  return rows
}

/**
 * Cocokkan berkas foto ke baris lewat nama berkas tanpa ekstensi: NPM, NIP, atau email.
 * Hasil: { matched: [[email huruf kecil, berkas]], unmatched: [nama berkas] }.
 */
export function matchPhotos(rows, files) {
  const owners = new Map()
  for (const row of rows) {
    for (const key of [squash(row.npm), squash(row.nip), squash(row.email)]) if (key) owners.set(key, row.email.toLowerCase())
  }
  const matched = []
  const unmatched = []
  for (const file of files) {
    const email = owners.get(squash(file.name.replace(/\.[^.]*$/, '')))
    if (email) matched.push([email, file])
    else unmatched.push(file.name)
  }
  return { matched, unmatched }
}

/** Isi permintaan untuk satu baris; hanya isian milik perannya yang dikirim (backend menolak isian peran lain). */
export function toPayload(row) {
  const body = { name: row.name, email: row.email, role: row.role }
  if (row.role === 'student') {
    if (row.npm.trim()) body.npm = row.npm
    if (row.asal_institusi.trim()) body.asal_institusi = row.asal_institusi
  }
  if (row.role === 'lecturer') body.nip = row.nip
  return body
}

// Sel yang diawali = + - @ dibaca sebagai rumus oleh Excel; diberi tanda petik agar tampil sebagai teks.
const csvCell = (value) => {
  const text = String(value ?? '')
  const safe = /^[=+\-@\t\r]/.test(text) ? `'${text}` : text
  return /[",\n\r;]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe
}

/** CSV tautan aktivasi akun yang berhasil dibuat; `rows` = [{ name, email, role, url, expiresAt }]. */
export function linksToCsv(rows) {
  const lines = [['Nama', 'Email', 'Peran', 'Tautan aktivasi', 'Berlaku sampai'], ...rows.map((r) => [r.name, r.email, r.role, r.url, r.expiresAt])]
  return lines.map((line) => line.map(csvCell).join(',')).join('\r\n')
}
