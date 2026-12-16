// Label giliran yang dipakai SAMA di detail riwayat dan Hasil Evaluasi: K01, K02, ... untuk konselor
// dan C01, C02, ... untuk klien, dihitung per pembicara (bukan turn_no mentah yang menghitung keduanya).

/** Peta { turn_no: 'K04' | 'C04' } dari seluruh giliran sebuah sesi. */
export function buildTurnLabels(turns = []) {
  const counts = { K: 0, C: 0 }
  const labels = {}
  for (const turn of [...turns].sort((a, b) => a.turn_no - b.turn_no)) {
    const prefix = turn.speaker === 'counselor' ? 'K' : 'C'
    counts[prefix] += 1
    labels[turn.turn_no] = `${prefix}${String(counts[prefix]).padStart(2, '0')}`
  }
  return labels
}

/** Label untuk satu turn_no; bila giliran tidak ada di daftar, jatuh ke '#<turn_no>' agar tidak kosong. */
export const labelFor = (labels, turnNo) => labels[turnNo] ?? `#${turnNo}`
