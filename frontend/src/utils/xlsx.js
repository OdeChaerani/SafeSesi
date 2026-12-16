// Baca lembar pertama berkas .xlsx menjadi teks berpemisah tab, agar lewat pengurai yang sama dengan CSV dan tempelan.
// .xlsx adalah ZIP berisi XML; keduanya cukup dibaca dengan fitur bawaan peramban.
// shortcut: hanya lembar xl/worksheets/sheet1.xml dan tanpa ZIP64; pakai pustaka bila perlu memilih lembar.

const NOT_XLSX = 'Berkas Excel tidak bisa dibaca. Simpan sebagai .xlsx atau CSV.'
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" }

const decode = (xml) =>
  xml.replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (all, code) => {
    if (code[0] !== '#') return ENTITIES[code] ?? all
    return String.fromCodePoint(code[1] === 'x' ? parseInt(code.slice(2), 16) : Number(code.slice(1)))
  })

// Semua <t> di dalam satu sel atau satu teks bersama (teks berformat terpecah jadi beberapa).
const textOf = (xml) =>
  decode([...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, '').matchAll(/<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g)].map((m) => m[1]).join(''))

async function unzip(buffer) {
  const view = new DataView(buffer)
  let end = buffer.byteLength - 22
  while (end >= 0 && view.getUint32(end, true) !== 0x06054b50) end -= 1
  if (end < 0) throw new Error(NOT_XLSX)
  const entries = new Map()
  let at = view.getUint32(end + 16, true)
  for (let i = view.getUint16(end + 10, true); i > 0; i -= 1) {
    const nameLength = view.getUint16(at + 28, true)
    const name = new TextDecoder().decode(new Uint8Array(buffer, at + 46, nameLength))
    entries.set(name, { method: view.getUint16(at + 10, true), size: view.getUint32(at + 20, true), local: view.getUint32(at + 42, true) })
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true)
  }
  return async (name) => {
    const entry = entries.get(name)
    if (!entry) return ''
    const start = entry.local + 30 + view.getUint16(entry.local + 26, true) + view.getUint16(entry.local + 28, true)
    const bytes = new Uint8Array(buffer, start, entry.size)
    if (entry.method === 0) return new TextDecoder().decode(bytes)
    return new Response(new Blob([bytes]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).text()
  }
}

// "C7" -> 2. Sel kosong tidak ditulis di XML, jadi kolom dibaca dari alamatnya.
const columnOf = (ref) => [...ref.replace(/\d/g, '')].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1

function cellText(attrs, body, shared) {
  const type = attrs.match(/\bt="(\w+)"/)?.[1]
  if (type === 'inlineStr') return textOf(body)
  const value = body.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? ''
  if (type === 's') return shared[Number(value)] ?? ''
  if (type === 'str' || !value) return decode(value)
  // Angka. Di atas 15 digit Excel sudah membuang digit aslinya: tampilkan bentuk ilmiah agar ditolak pratinjau.
  const number = Number(value)
  return Math.abs(number) < 1e15 ? String(number) : number.toExponential()
}

/** File atau Blob .xlsx -> teks: satu baris per baris lembar, sel dipisah tab. */
export async function xlsxToText(file) {
  const read = await unzip(await file.arrayBuffer())
  const sheet = await read('xl/worksheets/sheet1.xml')
  if (!sheet) throw new Error(NOT_XLSX)
  const shared = [...(await read('xl/sharedStrings.xml')).matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => textOf(m[1]))
  return [...sheet.matchAll(/<row\b[^>]*?(?:\/>|>([\s\S]*?)<\/row>)/g)]
    .map(([, row = '']) => {
      const cells = []
      for (const [, attrs, body = ''] of row.matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const ref = attrs.match(/\br="([A-Z]+\d+)"/)?.[1]
        let text = cellText(attrs, body, shared).replace(/[\t\r\n]+/g, ' ')
        if (text.includes('"')) text = `"${text.replace(/"/g, '""')}"`
        cells[ref ? columnOf(ref) : cells.length] = text
      }
      return Array.from(cells, (cell) => cell ?? '').join('\t')
    })
    .join('\n')
}
