// Isian datetime-local selalu dibaca sebagai WIB, sama dengan tenggat yang ditampilkan, apa pun zona perangkat.
const WIB_MS = 7 * 60 * 60 * 1000

export const toDueInput = (iso) => (iso ? new Date(new Date(iso).getTime() + WIB_MS).toISOString().slice(0, 16) : '')

/** Nilai yang tidak diubah dikembalikan persis, agar tenggat lama tidak terbaca sebagai tenggat baru. */
export const fromDueInput = (value, original) => {
  if (!value) return null
  return value === toDueInput(original) ? original : `${value}:00+07:00`
}
