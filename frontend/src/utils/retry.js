// Mengulang pekerjaan yang gagal sementara (jaringan putus, galat 5xx) tanpa membuat pengguna mengulang dari awal.
// Fungsi murni agar bisa diuji; `sleep` bisa diganti di tes.

/** Galat sementara = server tidak terjangkau (status 0) atau galat 5xx. Galat 4xx (rekaman hening, izin) tidak diulang. */
export const isTransientError = (err) => err?.status === 0 || err?.status >= 500

/** Menjalankan `task`; bila gagal sementara, mengulang hingga `retries` kali dengan jeda `delayMs`. Galat terakhir dilempar. */
export async function withRetry(task, { retries = 2, delayMs = 1000, shouldRetry = isTransientError, sleep = (ms) => new Promise((r) => setTimeout(r, ms)) } = {}) {
  for (let attempt = 0; ; attempt += 1) {
    try {
      return await task()
    } catch (err) {
      if (attempt >= retries || !shouldRetry(err)) throw err
      await sleep(delayMs)
    }
  }
}
