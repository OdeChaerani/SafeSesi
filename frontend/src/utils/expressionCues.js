// Memetakan segmen ekspresi per kalimat (offset karakter) + charEndMs dari TTS ke jadwal waktu (ms).
// Dipisahkan sebagai fungsi murni agar bisa dipakai useClientVoice dan diuji langsung di Node.

export function buildExpressionCues(segments, charEndMs = [], durationMs = 0, fallbackExpression = 'neutral') {
  const valid = Array.isArray(segments)
    ? segments.filter((s) => s && typeof s.expression === 'string' && s.expression.length > 0)
    : []

  if (valid.length === 0) {
    return [{ startMs: 0, endMs: Math.max(0, durationMs || 0), expression: fallbackExpression || 'neutral' }]
  }

  // Gabungkan segmen berurutan yang berlabel sama supaya tidak ada transisi kosong di tengah kalimat.
  const merged = []
  for (const seg of valid) {
    const startChar = Math.max(0, seg.start_char ?? 0)
    const endChar = Math.max(startChar, seg.end_char ?? startChar)
    const prev = merged.at(-1)
    if (prev && prev.expression === seg.expression) {
      prev.end_char = Math.max(prev.end_char, endChar)
    } else {
      merged.push({ start_char: startChar, end_char: endChar, expression: seg.expression })
    }
  }

  // Tanpa timestamp per huruf (charEndMs kosong): pakai label segmen pertama sejak suara mulai.
  if (!Array.isArray(charEndMs) || charEndMs.length === 0) {
    return [{ startMs: 0, endMs: Math.max(0, durationMs || 0), expression: merged[0].expression }]
  }

  const cues = []
  let prevEnd = 0
  for (let i = 0; i < merged.length; i += 1) {
    const seg = merged[i]
    const rawStart = i === 0 || seg.start_char <= 0
      ? 0
      : (charEndMs[Math.min(charEndMs.length - 1, seg.start_char - 1)] ?? prevEnd)
    const startMs = Math.max(prevEnd, rawStart)
    const endIdx = Math.min(charEndMs.length - 1, Math.max(0, seg.end_char - 1))
    const rawEnd = seg.end_char <= seg.start_char ? startMs : (charEndMs[endIdx] ?? startMs)
    const endMs = Math.max(startMs, rawEnd)
    cues.push({ startMs, endMs, expression: seg.expression })
    prevEnd = endMs
  }

  if (durationMs > cues.at(-1).endMs) {
    cues.at(-1).endMs = durationMs
  }
  return cues
}

export function expressionAtTime(cues, ms) {
  if (!Array.isArray(cues) || cues.length === 0) return null
  if (ms <= cues[0].startMs) return cues[0].expression
  for (const cue of cues) {
    if (ms >= cue.startMs && ms < cue.endMs) return cue.expression
  }
  return cues.at(-1).expression
}
