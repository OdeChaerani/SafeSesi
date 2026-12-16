/** Kartu "Waktu latihan" untuk StatCards. sessions = hasil useRequest daftar sesi. */
export default function practiceTimeStat(sessions) {
  const seconds = sessions.data?.total_duration_seconds
  return {
    id: 'waktu',
    title: 'Waktu latihan',
    icon: 'timer',
    subtitle: 'Akumulasi durasi sesi selesai',
    source: sessions,
    value: seconds,
    // Singkat agar muat di kartu: "2j 27m"; di bawah 1 jam angka menit dengan satuan kecil.
    format: (s) => (s >= 3600 ? `${Math.floor(s / 3600)}j ${Math.floor((s % 3600) / 60)}m` : s > 0 && s < 60 ? '<1' : String(Math.floor(s / 60))),
    unit: seconds < 3600 ? 'menit' : undefined,
  }
}
