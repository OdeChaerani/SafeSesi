import { DISPLAY_ORDER, LABEL_OF } from '../services/face/labels.js'

// Penataan data pengamatan suara dan wajah untuk tampilan (murni, tanpa React; diuji di tests/observation-view.test.mjs).

/** Panjang sesi (ms) dari giliran; dasar sumbu waktu. */
export const sessionSpanMs = (turns) => Math.max(0, ...turns.map((t) => t.end_ms ?? t.start_ms ?? 0))

const MEASURE_RATIOS = ['rate_ratio', 'pitch_ratio', 'energy_ratio']

/** Selisih terbesar dari rata-rata sendiri (|ln rasio|), terbesar di antara tiga ukuran; null bila tidak ada rasio. */
export function ratioDeviation(row) {
  const values = MEASURE_RATIOS.map((k) => row?.[k]).filter((v) => v != null && v > 0).map((v) => Math.abs(Math.log(v)))
  return values.length ? Math.max(...values) : null
}

/**
 * Giliran wajah berurutan dengan ekspresi sama digabung menjadi satu segmen; giliran "data tidak cukup" juga digabung
 * (expression null). Segmen menyambung tanpa celah: berakhir saat segmen berikutnya mulai, segmen pertama mulai di 0,
 * segmen terakhir berakhir di akhir sesi.
 */
export function faceSegments(faceTurns, spanMs) {
  const rows = [...faceTurns].sort((a, b) => a.start_ms - b.start_ms)
  const groups = []
  for (const row of rows) {
    const expression = row.enough ? row.expression : null
    const last = groups.at(-1)
    if (last && last.expression === expression) last.rows.push(row)
    else groups.push({ expression, rows: [row] })
  }
  return groups.map((g, i) => ({
    expression: g.expression,
    startMs: i === 0 ? 0 : g.rows[0].start_ms,
    endMs: i === groups.length - 1 ? Math.max(spanMs, g.rows[0].start_ms) : groups[i + 1].rows[0].start_ms,
  }))
}

// Warna pembeda label ekspresi (bukan penilaian); teks selalu memuat nama label.
export const EXPRESSION_COLOR = { neutral: '#3b82f6', happy: '#f5b51b', sad: '#6366f1', angry: '#dc2626', disgust: '#65a30d', fear: '#0d9488', surprise: '#f97316' }

// Ikon wajah dari Material Symbols (semua nama diperiksa tampil sebagai ikon, bukan teks).
export const EXPRESSION_ICON = {
  neutral: 'sentiment_neutral',
  happy: 'sentiment_satisfied',
  sad: 'sentiment_dissatisfied',
  angry: 'sentiment_very_dissatisfied',
  disgust: 'sick',
  fear: 'sentiment_stressed',
  surprise: 'sentiment_excited',
}

export const capitalize = (text) => text.charAt(0).toUpperCase() + text.slice(1)

/** Ekspresi per giliran yang datanya cukup: { turn_no: { expression, score } }. Giliran "data tidak cukup" tidak ada di sini. */
export const expressionByTurn = (face) =>
  Object.fromEntries((face?.turns ?? []).filter((r) => r.enough && r.expression).map((r) => [r.turn_no, { expression: r.expression, score: r.score }]))

const VOICE_PARTS = [['rate_ratio', 'kecepatan'], ['pitch_ratio', 'nada'], ['energy_ratio', 'kekuatan']]
const VOICE_WORDS = { rate_ratio: ['lebih cepat', 'lebih lambat'], pitch_ratio: ['lebih tinggi', 'lebih rendah'], energy_ratio: ['lebih kuat', 'lebih pelan'] }

/** Rasio terhadap rata-rata sesi sebagai persen, mis. '30% lebih cepat'; null bila membulat ke 0%. Deskriptif saja (Rubrik 2.6). */
export function percentFromAverage(ratio, key) {
  const percent = Math.round((ratio - 1) * 100)
  return percent === 0 ? null : `${Math.abs(percent)}% ${VOICE_WORDS[key][percent > 0 ? 0 : 1]}`
}

// Satu definisi pembulatan rasio untuk seluruh tampilan suara: satu desimal (0,95 -> 1,0; 1,04 -> 1,0; 1,05 -> 1,1).
const round1 = (v) => Math.round(v * 10) / 10
/** Rasio yang membulat ke 1,0 (selisih sekitar 5% ke bawah); tidak menambah informasi, jadi tidak disebut. */
const isAboutOne = (v) => round1(v) === 1

/** Ringkasan suara per giliran terukur: { turn_no: 'kecepatan 30% lebih cepat · nada 10% lebih tinggi dari rata-rata sesi' }. Ukuran sekitar rata-rata dilewati; tanpa ukuran tersisa, tidak ada entri. */
export function voiceByTurn(vocal) {
  const out = {}
  for (const r of vocal?.turns ?? []) {
    const parts = VOICE_PARTS.filter(([k]) => r.usable && r[k] != null && !isAboutOne(r[k])).map(([k, name]) => `${name} ${percentFromAverage(r[k], k)}`)
    if (parts.length) out[r.turn_no] = `${parts.join(' · ')} dari rata-rata sesi`
  }
  return out
}

// --- Ringkasan wajah untuk mahasiswa (aturan penyajian, bukan ambang penilaian) ---------------------------------

// Porsi terbesar >= batas ini ditulis "paling sering tampak X"; di bawahnya "bervariasi, paling sering X".
export const DOMINANT_SHARE = 0.5

/** Porsi ekspresi dari frame layak pada giliran yang datanya cukup: [{ expression, count, percent }], terbesar dulu; persen utuh berjumlah 100. */
export function expressionShares(faceTurns) {
  const counts = {}
  for (const r of faceTurns) if (r.enough) for (const [e, n] of Object.entries(r.frame_expressions ?? {})) counts[e] = (counts[e] ?? 0) + n
  const total = Object.values(counts).reduce((a, b) => a + b, 0)
  if (!total) return []
  const rows = Object.entries(counts)
    .map(([expression, count]) => ({ expression, count, exact: (count / total) * 100 }))
    .sort((a, b) => b.count - a.count || DISPLAY_ORDER.indexOf(a.expression) - DISPLAY_ORDER.indexOf(b.expression))
  rows.forEach((r) => { r.percent = Math.floor(r.exact) })
  let left = 100 - rows.reduce((n, r) => n + r.percent, 0) // sisa dibagi ke pecahan terbesar
  for (const r of [...rows].sort((a, b) => (b.exact % 1) - (a.exact % 1))) if (left-- > 0) r.percent += 1
  return rows.map(({ expression, count, percent }) => ({ expression, count, percent }))
}

/** Kalimat ringkasan: "paling sering tampak X" bila porsi terbesar >= DOMINANT_SHARE, selain itu "bervariasi". Kosong bila tidak ada data. */
export function summarySentence(shares) {
  if (!shares.length) return null
  const top = LABEL_OF[shares[0].expression]
  return shares[0].percent >= DOMINANT_SHARE * 100
    ? `Ekspresi wajah paling sering tampak ${top} (${shares[0].percent}% dari bagian yang terlihat).`
    : `Ekspresi wajah bervariasi, paling sering tampak ${top} (${shares[0].percent}% dari bagian yang terlihat).`
}

/** Persentase sesi saat wajah terlihat (frame layak dari semua frame); null bila belum ada frame. */
export const visiblePercent = (face) => (face?.frames_total ? Math.round((1 - face.unusable_fraction) * 100) : null)

/**
 * Data grafik jalur ekspresi: satu jalur per kelas yang muncul (urutan tetap menurut DISPLAY_ORDER; urutan tidak bermakna),
 * batang per segmen berekspresi, rentang "wajah kurang terlihat" (segmen tanpa label), dan awal tiap giliran konselor.
 */
export function swimlane(segments, turns) {
  const present = new Set(segments.map((s) => s.expression).filter(Boolean))
  return {
    lanes: DISPLAY_ORDER.filter((e) => present.has(e)),
    bars: segments.filter((s) => s.expression).map((s) => ({ expression: s.expression, startMs: s.startMs, endMs: s.endMs })),
    gaps: segments.filter((s) => !s.expression).map((s) => ({ startMs: s.startMs, endMs: s.endMs })),
    markers: turns
      .filter((t) => t.speaker === 'counselor' && t.start_ms != null)
      .map((t) => ({ turn_no: t.turn_no, startMs: t.start_ms, endMs: t.end_ms ?? t.start_ms })),
  }
}

// --- Momen yang menonjol (dibanding pola diri sendiri; bukan penilaian) -----------------------------------------

// Jumlah kartu paling banyak pada bagian "Momen yang menonjol".
export const MAX_STANDOUT_TURNS = 3

/**
 * Giliran konselor yang menonjol dibanding pola dirinya sendiri di sesi ini: suaranya menyimpang dari rata-ratanya,
 * dan/atau ekspresinya berbeda dari ekspresi yang paling sering. Urutan peringkat tanpa ambang: yang ekspresinya
 * berbeda dulu, lalu besar selisih suara. Hasil terurut menurut waktu, paling banyak MAX_STANDOUT_TURNS.
 * Tiap item: { turn, voice (baris vokal atau null), expression (atau null), differs, dominant }.
 */
export function standoutTurns({ vocalRows, faceTurns, turns, max = MAX_STANDOUT_TURNS }) {
  const dominant = expressionShares(faceTurns)[0]?.expression ?? null
  const vocalBy = Object.fromEntries(vocalRows.map((r) => [r.turn_no, r]))
  const faceBy = Object.fromEntries(faceTurns.map((r) => [r.turn_no, r]))
  const items = []
  for (const turn of turns) {
    if (turn.speaker !== 'counselor') continue
    const v = vocalBy[turn.turn_no]
    const f = faceBy[turn.turn_no]
    const deviation = v?.usable ? ratioDeviation(v) : null
    const expression = f?.enough ? f.expression : null
    const differs = expression != null && dominant != null && expression !== dominant
    if (deviation == null && !differs) continue
    items.push({ turn, voice: deviation != null ? v : null, deviation, expression, differs, dominant })
  }
  return items
    .sort((a, b) => Number(b.differs) - Number(a.differs) || (b.deviation ?? -1) - (a.deviation ?? -1))
    .slice(0, max)
    .sort((a, b) => a.turn.turn_no - b.turn.turn_no)
}

const comparedText = (v, key) => (isAboutOne(v) ? 'sekitar sama dengan rata-rata sesi' : `${percentFromAverage(v, key)} dari rata-rata sesi`)
const VOICE_PHRASES = [
  ['rate_ratio', 'kecepatan bicara'],
  ['pitch_ratio', 'nada'],
  ['energy_ratio', 'kekuatan suara'],
]

/** Kalimat suara untuk satu giliran, deskriptif seperti Rubrik 2.6 tetapi dalam persen; null bila tidak ada rasio. */
export function voiceSentence(row) {
  const available = VOICE_PHRASES.filter(([k]) => row?.usable && row[k] != null)
  // Ukuran yang sekitar rata-rata tidak menambah informasi; dilewati kecuali tidak ada yang lain (aturan penyajian).
  const notable = available.filter(([k]) => !isAboutOne(row[k]))
  const parts = (notable.length ? notable : available).map(([k, name]) => `${name} ${comparedText(row[k], k)}`)
  if (!parts.length) return null
  const list = parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} dan ${parts.at(-1)}`
  return `Pada giliran ini, ${list}.`
}

const VOICE_SUMMARY = [
  ['rate_ratio', 'Kecepatan bicara'],
  ['pitch_ratio', 'Nada suara'],
  ['energy_ratio', 'Kekuatan suara yang terekam'],
]

/**
 * Kalimat ringkasan suara per ukuran: giliran konselor dengan rasio tertinggi dan terendah terhadap rata-ratanya sendiri.
 * Hanya giliran konselor yang terukur; ukuran dengan giliran terukur kurang dari minTurns tidak dibuatkan kalimat.
 * Ujung yang sekitar rata-rata tidak disebut (aturan yang sama dengan voiceSentence); bila kedua ujung 1,0, atau tertinggi
 * dan terendahnya sama setelah dibulatkan, ukuran itu dilewati. Deskriptif, tanpa penilaian.
 * labelOf(turn_no) -> label giliran (K03).
 */
export function voiceSummarySentences(vocalRows, turns, minTurns, labelOf = (n) => `#${n}`) {
  const counselor = new Set(turns.filter((t) => t.speaker === 'counselor').map((t) => t.turn_no))
  const rows = vocalRows.filter((r) => r.usable && counselor.has(r.turn_no))
  const sentences = []
  for (const [key, subject] of VOICE_SUMMARY) {
    const measured = rows.filter((r) => r[key] != null && r[key] > 0)
    if (measured.length < minTurns) continue
    const high = measured.reduce((best, r) => (r[key] > best[key] ? r : best)) // seri: giliran yang paling awal
    const low = measured.reduce((best, r) => (r[key] < best[key] ? r : best))
    if (round1(high[key]) === round1(low[key])) continue
    const showHigh = !isAboutOne(high[key])
    const showLow = !isAboutOne(low[key])
    const highText = `paling tinggi di ${labelOf(high.turn_no)} (${percentFromAverage(high[key], key)} dari rata-rata sesi)`
    const lowText = `paling rendah di ${labelOf(low.turn_no)} (${percentFromAverage(low[key], key)}`
    if (showHigh && showLow) sentences.push(`${subject} ${highText} dan ${lowText}).`)
    else if (showHigh) sentences.push(`${subject} ${highText}.`)
    else if (showLow) sentences.push(`${subject} ${lowText} dari rata-rata sesi).`)
  }
  return sentences
}
