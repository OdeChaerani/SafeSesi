// Turunan tampilan dari respons GET /sessions/:id/evaluation. Fungsi murni agar bisa dicek tanpa browser.

const groupBy = (items, key) => {
  const out = {}
  for (const item of items) (out[item[key]] ??= []).push(item)
  return out
}

/** { engaging: [rentang, ...], ... }. Satu proses boleh punya beberapa rentang. */
export const groupProcesses = (processes = []) => groupBy(processes, 'process')

/** Rentang yang memang berbukti; kosong = "Belum cukup bukti". */
export const seenSpans = (spans = []) => spans.filter((p) => p.evidence_found)

/** { CODE: [turn_no, ...] }: giliran tempat kode dihitung (sudah satu per volley dari backend). */
export function turnsByCode(codesByTurn = []) {
  const out = {}
  for (const { turn_no: n, codes } of codesByTurn) {
    for (const { code } of codes) {
      const list = (out[code] ??= [])
      if (list.at(-1) !== n) list.push(n)
    }
  }
  return out
}

/** Catatan per giliran untuk Transkrip: kode tidak dihitung, kepala volley, dan contoh respons. */
export function transcriptNotes(evaluation) {
  return {
    uncounted: groupBy(evaluation?.uncounted_codes ?? [], 'turn_no'),
    volleyHead: Object.fromEntries((evaluation?.volley_continuations ?? []).map((v) => [v.turn_no, v.volley_head])),
    alternatives: groupBy((evaluation?.feedback ?? []).filter((f) => f.kind === 'alternative_response'), 'turn_no'),
  }
}

// Rujukan giliran di teks: "[T7]", "[T7, T15]", "[K04]", atau telanjang "T7" / "K04".
const TURN_REF = /\[\s*[TKC]\d+(?:\s*,\s*[TKC]\d+)*\s*\]|\b(?:T\d+|[KC]\d{2,})\b/g

/**
 * Memecah teks menjadi [teks, [turn_no, ...], teks, ...]; indeks ganjil = rujukan.
 * T# = turn_no (evaluasi lama); K##/C## = label UI. Rujukan yang salah satunya tidak ada di transkrip
 * dibiarkan sebagai teks apa adanya.
 */
export function splitTurnRefs(text, labels) {
  const turnOf = new Map(Object.entries(labels).map(([n, label]) => [label, Number(n)]))
  const resolve = (ref) => {
    if (ref[0] !== 'T') return turnOf.get(ref)
    const turnNo = Number(ref.slice(1))
    return labels[turnNo] ? turnNo : undefined
  }
  const parts = []
  let last = 0
  for (const match of text.matchAll(TURN_REF)) {
    const turnNos = match[0].match(/[TKC]\d+/g).map(resolve)
    if (turnNos.includes(undefined)) continue
    parts.push(text.slice(last, match.index), turnNos)
    last = match.index + match[0].length
  }
  parts.push(text.slice(last))
  return parts
}

// Rujukan bagian manual MITI yang ditulis model di alasan: "(E.4.e.1)", "(E.4.e.1, E.4.d)", atau tanpa kurung.
const SECTION_REF = /\(?\bE\.\d+(?:\.[A-Za-z0-9]+)*(?:\s*,\s*E\.\d+(?:\.[A-Za-z0-9]+)*)*\)?/g

/** Memecah teks menjadi [teks, 'E.4.e.1', teks, ...]; indeks ganjil = bagian manual (tanpa kurung). */
export function splitManualRefs(text) {
  const parts = []
  let last = 0
  for (const match of text.matchAll(SECTION_REF)) {
    parts.push(text.slice(last, match.index), match[0].replace(/^\(|\)$/g, ''))
    last = match.index + match[0].length
  }
  parts.push(text.slice(last))
  return parts
}

/** Isi popover bukti untuk satu giliran: ucapan konselor terkait dan ucapan klien sesudahnya. */
export function exchangeAt(turns, turnNo) {
  const index = turns.findIndex((t) => t.turn_no === turnNo)
  if (index < 0) return {}
  if (turns[index].speaker === 'counselor') {
    const next = turns[index + 1]
    return { counselor: turns[index], client: next?.speaker === 'client' ? next : undefined }
  }
  // Bukti berupa ucapan klien: tampilkan bersama ucapan konselor sebelumnya.
  return { counselor: turns.slice(0, index).findLast((t) => t.speaker === 'counselor'), client: turns[index] }
}
