// Ekspor tabel (header + baris) ke CSV, XLSX, dan PDF. Tanpa pustaka: XLSX ditulis sebagai ZIP tanpa kompresi,
// PDF lewat dialog cetak peramban ("Simpan sebagai PDF"), sama seperti PDF di halaman evaluasi.
// shortcut: XLSX satu lembar dengan header tebal dan lebar kolom; pakai pustaka bila perlu format lanjutan.
// XLSX dan PDF diberi kop SafeSesi dan keterangan di bawah; CSV tetap data murni agar bisa diimpor ke aplikasi lain.

const BRAND = 'SafeSesi'
const FOOTER = 'Dokumen ini dibuat otomatis oleh SafeSesi, simulator klien virtual untuk latihan konseling Motivational Interviewing.'

/** table = { header: string[], rows: (string | number | null)[][] }. Angka tetap angka; null dan '' dibiarkan kosong. */

// Sel teks yang diawali karakter ini dibaca Excel sebagai rumus, mis. nama "=HYPERLINK(...)".
const FORMULA_START = /^[=+\-@\t\r]/

const csvCell = (value) => {
  if (value === null || value === undefined || value === '') return ''
  // Koma desimal dan pemisah titik koma: itu yang dibaca Excel berbahasa Indonesia.
  if (typeof value === 'number') return String(value).replace('.', ',')
  const text = FORMULA_START.test(value) ? `'${value}` : value
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

/** Teks CSV berpemisah titik koma, diawali BOM agar Excel membaca huruf Indonesia dengan benar. */
export const toCsv = ({ header, rows }) => `\uFEFF${[header, ...rows].map((row) => row.map(csvCell).join(';')).join('\r\n')}\r\n`

// ---- XLSX ----------------------------------------------------------------------------------------

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc32 = (bytes) => {
  let c = 0xffffffff
  for (const byte of bytes) c = CRC_TABLE[(c ^ byte) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

/** ZIP tanpa kompresi (metode 0). files = [[nama, teks]]. */
export function zipStore(files) {
  const encoder = new TextEncoder()
  const chunks = []
  const central = []
  let offset = 0
  const push = (bytes) => {
    chunks.push(bytes)
    offset += bytes.length
  }
  for (const [name, text] of files) {
    const nameBytes = encoder.encode(name)
    const data = encoder.encode(text)
    const crc = crc32(data)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true)
    local.setUint16(4, 20, true)
    local.setUint16(6, 0x0800, true) // nama berkas UTF-8
    local.setUint16(10, 0, true)
    local.setUint16(12, 0x21, true) // 1980-01-01
    local.setUint32(14, crc, true)
    local.setUint32(18, data.length, true)
    local.setUint32(22, data.length, true)
    local.setUint16(26, nameBytes.length, true)
    const head = new DataView(new ArrayBuffer(46))
    head.setUint32(0, 0x02014b50, true)
    head.setUint16(4, 20, true)
    head.setUint16(6, 20, true)
    head.setUint16(8, 0x0800, true)
    head.setUint16(14, 0x21, true)
    head.setUint32(16, crc, true)
    head.setUint32(20, data.length, true)
    head.setUint32(24, data.length, true)
    head.setUint16(28, nameBytes.length, true)
    head.setUint32(42, offset, true)
    central.push(new Uint8Array(head.buffer), nameBytes)
    push(new Uint8Array(local.buffer))
    push(nameBytes)
    push(data)
  }
  const centralStart = offset
  for (const bytes of central) push(bytes)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true)
  end.setUint16(8, files.length, true)
  end.setUint16(10, files.length, true)
  end.setUint32(12, offset - centralStart, true)
  end.setUint32(16, centralStart, true)
  push(new Uint8Array(end.buffer))
  return new Blob(chunks, { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' })
}

const XML_HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
const NS = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main'
// eslint-disable-next-line no-control-regex
const escapeXml = (text) => String(text).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '').replace(/[&<>"]/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch])
const columnName = (index) => {
  let name = ''
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name
  return name
}

const STYLES = `${XML_HEAD}<styleSheet xmlns="${NS}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`

/** Blob .xlsx satu lembar. Kop (SafeSesi, judul, keterangan) dan keterangan akhir bila title diisi; header tebal; angka tetap angka. */
export function toXlsx({ header, rows }, { sheetName = 'Rekap', title = '', subtitle = '' } = {}) {
  const body = [header, ...rows]
  const widths = header.map((_, c) => Math.min(40, Math.max(8, ...body.map((row) => String(row[c] ?? '').length)) + 2))
  const top = title ? [[BRAND], [title], [subtitle], []] : []
  const all = [...top, ...body, ...(title ? [[], [FOOTER]] : [])]
  const bold = new Set(title ? [0, 1, top.length] : [0])
  const cell = (value, r, c) => {
    const ref = `${columnName(c)}${r + 1}`
    if (value === null || value === undefined || value === '') return ''
    if (typeof value === 'number') return `<c r="${ref}"><v>${value}</v></c>`
    return `<c r="${ref}" t="inlineStr"${bold.has(r) ? ' s="1"' : ''}><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`
  }
  const sheetData = all.map((row, r) => `<row r="${r + 1}">${row.map((value, c) => cell(value, r, c)).join('')}</row>`).join('')
  const cols = widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')
  return zipStore([
    ['[Content_Types].xml', `${XML_HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`],
    ['_rels/.rels', `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`],
    ['xl/workbook.xml', `${XML_HEAD}<workbook xmlns="${NS}" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${escapeXml(sheetName.slice(0, 31))}" sheetId="1" r:id="rId1"/></sheets></workbook>`],
    ['xl/_rels/workbook.xml.rels', `${XML_HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`],
    ['xl/styles.xml', STYLES],
    ['xl/worksheets/sheet1.xml', `${XML_HEAD}<worksheet xmlns="${NS}"><cols>${cols}</cols><sheetData>${sheetData}</sheetData></worksheet>`],
  ])
}

// ---- PDF (dialog cetak) ----------------------------------------------------------------------------

/** Membuka dialog cetak untuk tabel; pengguna memilih "Simpan sebagai PDF". title dan subtitle opsional. */
export function printTable({ header, rows }, { title, subtitle = '' }) {
  const cell = (tag, value) => `<${tag}>${escapeXml(value ?? '')}</${tag}>`
  const html = `<!doctype html><html lang="id"><head><meta charset="utf-8"><title>${escapeXml(title)}</title><style>
    @page { size: ${header.length > 7 ? 'A4 landscape' : 'A4'}; margin: 12mm; }
    body { font-family: Arial, sans-serif; color: #1e1a34; font-size: 11px; }
    .brand { display: flex; justify-content: space-between; align-items: baseline; border-bottom: 2px solid #584b96; padding-bottom: 6px; margin-bottom: 10px; }
    .brand b { font-size: 18px; color: #584b96; } .brand span { font-size: 10px; color: #64748b; }
    h1 { font-size: 16px; margin: 0 0 2px; } p { margin: 0 0 10px; color: #475569; }
    .mark { position: fixed; top: 38%; left: 0; right: 0; text-align: center; font-size: 110px; font-weight: bold; color: rgba(88, 75, 150, 0.07); transform: rotate(-28deg); z-index: 0; pointer-events: none; }
    .foot { margin-top: 14px; font-size: 9px; color: #64748b; border-top: 1px solid #cbd5e1; padding-top: 3px; break-inside: avoid; }
    table { position: relative; z-index: 1; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #cbd5e1; padding: 4px 6px; text-align: center; vertical-align: top; }
    th { background: #ede9fe; } td:nth-child(2), th:nth-child(2) { text-align: left; }
    tr { break-inside: avoid; } thead { display: table-header-group; }
  </style></head><body><div class="mark" aria-hidden="true">${BRAND}</div>
    <div class="brand"><b>${BRAND}</b><span>Simulator klien virtual untuk latihan konseling MI</span></div><h1>${escapeXml(title)}</h1><p>${escapeXml(subtitle)}</p>
    <table><thead><tr>${header.map((h) => cell('th', h)).join('')}</tr></thead>
    <tbody>${rows.map((row) => `<tr>${row.map((v) => cell('td', typeof v === 'number' ? String(v).replace('.', ',') : v)).join('')}</tr>`).join('')}</tbody></table>
    <div class="foot">${escapeXml(FOOTER)}</div>
  </body></html>`
  const frame = document.createElement('iframe')
  frame.setAttribute('aria-hidden', 'true')
  frame.style.cssText = 'position:fixed;right:0;bottom:0;width:0;height:0;border:0'
  frame.onload = () => {
    frame.contentWindow.focus()
    frame.contentWindow.print()
    setTimeout(() => frame.remove(), 60_000)
  }
  frame.srcdoc = html
  document.body.append(frame)
}

/** Mengunduh Blob atau teks sebagai berkas. */
export function downloadFile(content, filename, type = 'text/csv;charset=utf-8') {
  const blob = content instanceof Blob ? content : new Blob([content], { type })
  const url = URL.createObjectURL(blob)
  Object.assign(document.createElement('a'), { href: url, download: filename }).click()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
