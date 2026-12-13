// Mengubah galat teknis dari server menjadi kalimat yang bisa dibaca pengguna. Respons backend tidak diubah,
// jadi Swagger dan log tetap menampilkan galat aslinya. Fungsi murni agar bisa diuji.

/** Pesan umum menurut kode status, dipakai saat server tidak memberi pesan yang layak dibaca. */
export function statusMessage(status) {
  if (status >= 500) return 'Terjadi gangguan di server. Coba lagi sebentar lagi.'
  if (status === 404) return 'Data yang diminta tidak ditemukan.'
  if (status === 403) return 'Tidak ada izin untuk tindakan ini.'
  if (status === 429) return 'Terlalu banyak permintaan. Coba lagi beberapa saat lagi.'
  return 'Permintaan tidak dapat diproses. Coba lagi.'
}

// Teks bawaan kerangka server (bahasa Inggris), bukan pesan buatan aplikasi.
const FRAMEWORK_DEFAULTS = new Set(['Not Found', 'Method Not Allowed', 'Internal Server Error', 'Bad Request', 'Forbidden', 'Unauthorized'])

/** `detail` berupa teks dari server. Teks bawaan kerangka diganti pesan umum; pesan buatan aplikasi dipakai apa adanya. */
export function friendlyDetail(detail, status) {
  if (typeof detail !== 'string' || !detail.trim() || FRAMEWORK_DEFAULTS.has(detail)) return statusMessage(status)
  return detail
}

/**
 * Satu entri galat validasi FastAPI/Pydantic. Pesan buatan aplikasi (type value_error, ditulis dalam
 * bahasa Indonesia di validator) dipakai apa adanya; pesan bawaan berbahasa Inggris dipetakan menurut type-nya.
 */
export function validationMessage(item) {
  const type = item?.type ?? ''
  const ctx = item?.ctx ?? {}
  if (type === 'value_error' || type === 'assertion_error') return String(item.msg ?? '').replace(/^(Value|Assertion) error, /, '') || 'Isian tidak valid.'
  if (type === 'missing') return 'Ada isian yang belum diisi.'
  if (type === 'string_too_short') return ctx.min_length > 1 ? `Isian minimal ${ctx.min_length} karakter.` : 'Isian tidak boleh kosong.'
  if (type === 'string_too_long') return ctx.max_length ? `Isian maksimal ${ctx.max_length} karakter.` : 'Isian terlalu panjang.'
  if (['greater_than', 'greater_than_equal', 'less_than', 'less_than_equal', 'multiple_of'].includes(type)) return 'Angka di luar batas yang diizinkan.'
  if (/^(int|float|decimal)_/.test(type)) return 'Isian harus berupa angka.'
  if (/^(datetime|date|time|timezone)/.test(type)) return 'Tanggal atau waktu tidak valid.'
  if (type === 'literal_error' || type === 'enum' || type === 'bool_parsing' || type === 'bool_type') return 'Pilihan tidak valid.'
  if (type === 'json_invalid' || type.endsWith('_type') || type === 'model_attributes_type') return 'Data yang dikirim tidak valid.'
  return 'Isian tidak valid.'
}
