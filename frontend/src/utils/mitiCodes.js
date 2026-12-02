// Satu-satunya peta label kode perilaku MITI 4.2.1 untuk tampilan. Kunci = enum internal (backend/database);
// label = singkatan seperti manual dan Rubrik; name = nama lengkap; info = arti dalam bahasa Indonesia.
export const MITI_CODES = {
  GI: { label: 'GI', name: 'Giving Information', info: 'Memberi informasi atau penjelasan tanpa membujuk.' },
  P: { label: 'Persuade', name: 'Persuade', info: 'Membujuk: memberi saran atau arahan tanpa meminta izin klien.' },
  PWP: { label: 'PWP', name: 'Persuade with Permission', info: 'Saran atau bujukan dalam kondisi izin: klien meminta pendapat, konselor meminta izin, atau saran diberi bahasa yang menghargai pilihan klien.' },
  Q: { label: 'Q', name: 'Question', info: 'Pertanyaan, terbuka maupun tertutup.' },
  SR: { label: 'SR', name: 'Simple Reflection', info: 'Refleksi sederhana: mengulang ucapan klien dengan kata lain.' },
  CR: { label: 'CR', name: 'Complex Reflection', info: 'Refleksi kompleks: menangkap makna yang tersirat dari ucapan klien.' },
  AF: { label: 'AF', name: 'Affirm', info: 'Afirmasi: menghargai usaha atau kekuatan klien.' },
  SEEK: { label: 'Seek', name: 'Seeking Collaboration', info: 'Mengajak berbagi kendali: meminta izin, mencari kesepakatan tentang agenda/arah sesi, atau menanyakan pandangan klien atas informasi secara sungguh-sungguh. Menanyakan pengetahuan klien termasuk Q.' },
  EA: { label: 'Emphasize', name: 'Emphasizing Autonomy', info: 'Menegaskan otonomi: klien yang memutuskan.' },
  CONFRONT: { label: 'Confront', name: 'Confront', info: 'Konfrontasi: menyalahkan, mengkritik, atau berdebat dengan klien.' },
}

/** Perilaku tidak sejalan dengan MI (MINA). */
export const MINA_CODES = ['P', 'CONFRONT']

export const codeLabel = (code) => MITI_CODES[code]?.label ?? code

/** "Emphasize — Emphasizing Autonomy"; sekali saja bila label dan nama sama. */
export function codeFullName(code) {
  const { label, name } = MITI_CODES[code]
  return label === name ? name : `${label} — ${name}`
}
