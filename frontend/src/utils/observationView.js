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

/** Nomor giliran dengan selisih terbesar dari rata-rata sendiri (maks `count`), terurut menurut waktu. Deskriptif, bukan penilaian. */
export function highlightTurns(vocalRows, count = 2) {
  return vocalRows
    .filter((r) => r.usable && ratioDeviation(r) != null)
    .sort((a, b) => ratioDeviation(b) - ratioDeviation(a))
    .slice(0, count)
    .map((r) => r.turn_no)
    .sort((a, b) => a - b)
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

/** Ekspresi per giliran yang datanya cukup: { turn_no: { expression, score } }. Giliran "data tidak cukup" tidak ada di sini. */
export const expressionByTurn = (face) =>
  Object.fromEntries((face?.turns ?? []).filter((r) => r.enough && r.expression).map((r) => [r.turn_no, { expression: r.expression, score: r.score }]))

const VOICE_PARTS = [['rate_ratio', 'kecepatan'], ['pitch_ratio', 'nada'], ['energy_ratio', 'kekuatan']]
const fmt = (v) => v.toLocaleString('id-ID', { maximumFractionDigits: 1 })

/** Ringkasan suara per giliran terukur: { turn_no: 'kecepatan ×1,3 · nada ×1,1 rata-ratamu' }. Hanya yang punya rasio; deskriptif. */
export function voiceByTurn(vocal) {
  const out = {}
  for (const r of vocal?.turns ?? []) {
    const parts = VOICE_PARTS.filter(([k]) => r.usable && r[k] != null).map(([k, name]) => `${name} ×${fmt(r[k])}`)
    if (parts.length) out[r.turn_no] = `${parts.join(' · ')} rata-ratamu`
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
    ? `Ekspresi wajahmu paling sering tampak ${top} (${shares[0].percent}% dari bagian yang terlihat).`
    : `Ekspresi wajahmu bervariasi, paling sering tampak ${top} (${shares[0].percent}% dari bagian yang terlihat).`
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
