// Langkah onboarding mahasiswa. Tiap langkah punya satu tugas dan syarat selesainya:
//   done: { type: 'route', path }   pindah ke halaman itu
//         { type: 'click', target } klik elemen [data-tour=target]
//         { type: 'input', target } mengetik di dalam elemen [data-tour=target]
//         { type: 'event', name }   kejadian window (dari ruang latihan pengantar)
//         { type: 'manual' }        tombol "lanjut" di kartu
// target = elemen yang disorot (boleh kosong atau belum tampil: kartu tampil di tengah dan halaman tidak diblokir).
// at/goTo = halaman tempat langkah ini dikerjakan; bila pengguna sedang di tempat lain, kartu menawarkan kembali.
import { PRACTICE_ENDED_EVENT, PRACTICE_FIRST_LINE, PRACTICE_REPLIED_EVENT } from '../../services/practiceApi'

const BRIEFING = /^\/latihan-mandiri\/[^/]+\/briefing$/

export const PRACTICE_PATH = '/latihan-pengantar'

export const ONBOARDING_STEPS = [
  {
    id: 'selamat-datang',
    modal: true,
    title: 'Selamat datang di SafeSesi',
    description: 'Di sini kamu berlatih konseling Motivational Interviewing dengan klien virtual. Yuk kenalan sambil langsung mencoba!',
    done: { type: 'manual' },
    startLabel: 'Mulai pengenalan',
  },
  {
    id: 'menu-latihan-mandiri',
    target: 'nav-latihan-mandiri',
    title: 'Latihan Mandiri',
    task: 'Klik menu Latihan Mandiri.',
    description: 'Di sini kamu berlatih kapan saja dengan skenario dari katalog, tanpa tenggat.',
    done: { type: 'click', target: 'nav-latihan-mandiri' },
  },
  {
    id: 'pilih-skenario',
    target: 'katalog-kartu', // kartu klien Nadia saja: daftar penuh lebih tinggi dari layar dan kartu panduan akan menutupi isinya
    at: (path) => path === '/latihan-mandiri',
    goTo: '/latihan-mandiri',
    title: 'Pilih Skenario',
    task: 'Klik Mulai latihan pada skenario Nadia.',
    description: 'Tiap kartu berisi profil singkat klien dan target perubahan. Tombol Mulai latihan membuka briefing dulu, belum langsung sesi.',
    done: { type: 'route', path: BRIEFING },
  },
  {
    id: 'briefing',
    target: 'briefing-profil',
    at: (path) => BRIEFING.test(path),
    goTo: '/latihan-mandiri', // alamat briefing bergantung pada skenario yang dipilih, jadi kembali ke katalog
    backTo: -1,
    title: 'Briefing',
    description: 'Sebelum mulai, baca identitas klien, target perubahan, dan latar situasinya.',
    done: { type: 'manual' },
    nextLabel: 'Lanjut',
  },
  {
    id: 'baca-aksi',
    target: 'briefing-aksi-isi',
    at: (path) => BRIEFING.test(path),
    goTo: '/latihan-mandiri',
    backTo: -1,
    title: 'Kartu Mulai Latihan',
    description: 'Pilih Dari awal untuk percakapan baru, atau Lanjutkan untuk meneruskan sesi sebelumnya. Di bawahnya ada catatan privasi dan tata cara sesi yang perlu kamu baca sebelum mulai.',
    done: { type: 'manual' },
    nextLabel: 'Lanjut',
  },
  {
    id: 'buka-ruang-latihan',
    target: 'briefing-mulai',
    at: (path) => BRIEFING.test(path),
    goTo: '/latihan-mandiri',
    backTo: -1, // alamat briefing bergantung pada skenario: kembali ke sana lewat riwayat peramban
    title: 'Mulai Sesi',
    task: 'Klik Mulai sesi.',
    description: 'Klik ini tombol ini untuk masuk ke ruang simulasi. ',
    done: { type: 'route', path: PRACTICE_PATH },
    avoid: 'briefing-aksi', // kartu panduan tidak boleh menutupi kartu Mulai latihan
    intercept: { target: 'briefing-mulai', to: PRACTICE_PATH }, // klik dialihkan ke ruang latihan, bukan memulai sesi sungguhan
  },
  {
    id: 'info-klien',
    target: 'sim-info',
    at: (path) => path === PRACTICE_PATH,
    goTo: PRACTICE_PATH,
    title: 'Info Klien',
    task: 'Klik tombol Klien.',
    done: { type: 'click', target: 'sim-info' },
  },
  {
    id: 'baca-info-klien',
    target: 'sim-info-isi',
    at: (path) => path === PRACTICE_PATH,
    goTo: PRACTICE_PATH,
    title: 'Profil Klien',
    description: 'Profil klien bisa dibuka kapan saja selama percakapan. Baca identitas, ringkasan, dan target perubahannya sebelum mulai bicara.',
    done: { type: 'manual' },
    nextLabel: 'Lanjut',
  },
  {
    id: 'kamera',
    target: 'sim-kamera',
    at: (path) => path === PRACTICE_PATH,
    goTo: PRACTICE_PATH,
    title: 'Kamera',
    task: 'Klik tombol Kamera.',
    done: { type: 'click', target: 'sim-kamera' },
  },
  {
    id: 'baca-kamera',
    target: 'sim-kamera-isi',
    at: (path) => path === PRACTICE_PATH,
    goTo: PRACTICE_PATH,
    title: 'Kamera',
    description: 'Pratinjau kameramu tampil di sini. Pada sesi sungguhan, ekspresi wajah diamati dan hasilnya masuk ke evaluasi. Pada pengenalan ini, tidak ada yang direkam.',
    done: { type: 'manual' },
    nextLabel: 'Lanjut',
  },
  {
    id: 'kirim-respons',
    target: 'sim-input',
    at: (path) => path === PRACTICE_PATH,
    goTo: PRACTICE_PATH,
    title: 'Mengobrol dengan Klien',
    task: 'Tekan mikrofon, ucapkan kalimat ini, lalu tekan tombol centang.',
    say: PRACTICE_FIRST_LINE,
    description: 'Satu rekaman dihitung satu giliran.',
    done: { type: 'event', name: PRACTICE_REPLIED_EVENT },
  },
  {
    id: 'baca-jawaban',
    target: ['sim-avatar', 'sim-bubble'],
    at: (path) => path === PRACTICE_PATH,
    goTo: PRACTICE_PATH,
    title: 'Jawaban Klien',
    description: 'Klien menjawab lewat gelembung di dekat avatar, lengkap dengan ekspresinya. Jawaban terbaru selalu tampil di sini, jadi kamu tidak perlu membuka transkrip untuk membacanya.',
    done: { type: 'manual' },
    nextLabel: 'Lanjut',
  },
  {
    id: 'transkrip',
    target: 'sim-transkrip',
    at: (path) => path === PRACTICE_PATH,
    goTo: PRACTICE_PATH,
    title: 'Transkrip',
    task: 'Klik tombol Transkrip.',
    done: { type: 'click', target: 'sim-transkrip' },
  },
  {
    id: 'baca-transkrip',
    target: 'sim-transkrip-isi',
    at: (path) => path === PRACTICE_PATH,
    goTo: PRACTICE_PATH,
    title: 'Transkrip',
    description: 'Seluruh percakapan tercatat di sini. Ucapan klien terbaru juga tampil di gelembung dekat avatar.',
    done: { type: 'manual' },
    nextLabel: 'Lanjut',
  },
  {
    id: 'akhiri-sesi',
    target: 'sim-akhiri',
    at: (path) => path === PRACTICE_PATH,
    goTo: PRACTICE_PATH,
    title: 'Akhiri Sesi',
    task: 'Klik Akhiri sesi, lalu konfirmasi.',
    description: 'Sesi tidak harus sampai tahap perencanaan. Pada latihan sungguhan, setelah sesi ditutup kamu bisa membuka hasil evaluasinya.',
    done: { type: 'event', name: PRACTICE_ENDED_EVENT },
    thenGoTo: '/beranda', // layar akhir ruang latihan tidak punya menu samping, jadi langsung ke beranda
  },
  {
    id: 'menu-kelas',
    noBack: true, // sesi contoh sudah diakhiri; mundur berarti mengulang percakapan dari awal
    target: 'nav-kelas-saya',
    at: (path) => path !== PRACTICE_PATH, // layar akhir ruang latihan tidak punya menu samping
    goTo: '/beranda',
    title: 'Kelas',
    task: 'Klik menu Kelas.',
    description:
      'Selain latihan mandiri, kamu juga berlatih di kelas lewat latihan yang ditetapkan dosen.\n\n' +
      'Bedanya dengan latihan mandiri:\n' +
      '• Jumlah percobaan, sesi dan tenggat latihan diatur dosen.\n' +
      '• Hasil evaluasi sesi kelas bisa dilihat dosen.\n' +
      '• Dosen bisa memberi nilai dan catatan.\n\n' +
      'Belum ada kelas? Halamannya kosong sampai kamu ditambahkan ke sebuah kelas.',
    done: { type: 'click', target: 'nav-kelas-saya' },
    confirm: true, // setelah diklik, kartu tetap tampil dengan tombol Lanjut agar penjelasannya sempat dibaca
  },
  {
    id: 'menu-riwayat',
    target: 'nav-riwayat',
    at: (path) => path !== PRACTICE_PATH, // layar akhir ruang latihan tidak punya menu samping
    goTo: '/beranda',
    title: 'Riwayat',
    task: 'Klik menu Riwayat.',
    description:
      'Semua sesi yang pernah kamu jalankan, mandiri maupun kelas, tercatat di sini. Dari sini kamu bisa membuka hasil evaluasinya atau melanjutkan sesi yang belum selesai.',
    done: { type: 'click', target: 'nav-riwayat' },
    confirm: true, // setelah diklik, kartu tetap tampil dengan tombol Lanjut agar penjelasannya sempat dibaca
  },
  {
    id: 'menu-panduan',
    target: 'nav-panduan-miti',
    at: (path) => path !== PRACTICE_PATH, // layar akhir ruang latihan tidak punya menu samping
    goTo: '/beranda',
    title: 'Panduan MITI',
    task: 'Klik menu Panduan MITI.',
    description:
      'Penjelasan tentang MITI, kerangka yang dipakai menilai percakapanmu. Baca ini untuk memahami kode perilaku dan skor pada hasil evaluasi.',
    done: { type: 'click', target: 'nav-panduan-miti' },
    confirm: true, // setelah diklik, kartu tetap tampil dengan tombol Lanjut agar penjelasannya sempat dibaca
  },
  {
    id: 'tombol-bantuan',
    target: 'tombol-bantuan',
    title: 'Tombol Bantuan',
    description: 'Tombol ini ada di pojok kanan bawah. Dari sini kamu membuka panduan halaman yang sedang tampil dan mengulang pengenalan ini kapan saja.',
    done: { type: 'manual' },
    nextLabel: 'Lanjut',
  },
  {
    id: 'selesai',
    modal: true,
    title: 'Pengenalan selesai',
    description: 'Kamu sudah mencoba katalog latihan mandiri, briefing, ruang simulasi, dan mengenal menu utama. Saatnya memulai latihanmu sendiri!',
    done: { type: 'manual' },
    nextLabel: 'Selesai',
  },
]
