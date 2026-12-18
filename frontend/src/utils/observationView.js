import { DISPLAY_ORDER, LABEL_OF } from '../services/face/labels.js'

// Penataan data pengamatan suara dan wajah untuk tampilan (murni, tanpa React; diuji di tests/observation-view.test.mjs).

/** Panjang sesi (ms) dari giliran; dasar sumbu waktu. */
export const sessionSpanMs = (turns) => Math.max(0, ...turns.map((t) => t.end_ms ?? t.start_ms ?? 0))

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

export const VOICE_MEASURES = [
  { key: 'speaking_rate', label: 'Kecepatan', unit: 'suku kata/detik', short: 'suku kata/dtk', icon: 'speed', digits: 1 },
  { key: 'mean_pitch', label: 'Nada', unit: 'Hz', short: 'Hz', icon: 'music_note', digits: 0 },
  { key: 'mean_energy', label: 'Kekuatan', unit: 'RMS', short: 'RMS', icon: 'volume_up', digits: 3 },
]

/** Nilai terukur satu giliran apa adanya, tanpa pembanding (mis. '4,8 suku kata/detik'); null bila tidak terukur. */
export const voiceValue = (row, { key, unit, digits }) =>
  row?.usable && row[key] != null ? `${row[key].toLocaleString('id-ID', { maximumFractionDigits: digits })} ${unit}` : null

/** Suara per giliran terukur untuk transkrip: { turn_no: [{ key, icon, label, text: '4,8 suku kata/dtk', full: 'Kecepatan: 4,8 suku kata/detik' }] }. */
export function voiceByTurn(vocal) {
  const out = {}
  for (const r of vocal?.turns ?? []) {
    const parts = VOICE_MEASURES.flatMap((m) => {
      const full = voiceValue(r, m)
      return full ? [{ key: m.key, icon: m.icon, label: m.label, text: full.replace(m.unit, m.short), full: `${m.label}: ${full}` }] : []
    })
    if (parts.length) out[r.turn_no] = parts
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
