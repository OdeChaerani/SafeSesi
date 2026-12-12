// Definisi langkah Panduan Fitur untuk semua peran (Mahasiswa, Dosen, Admin).
// Setiap langkah menunjuk elemen lewat atribut [data-tour="..."]. Langkah yang elemennya belum tampil dilewati otomatis.

const TOURS = [
  // --- Mahasiswa ---
  {
    match: (path) => path === '/' || path === '/beranda',
    label: 'Beranda',
    steps: [
      {
        target: 'beranda-panduan',
        title: 'Panduan MITI 4.2.1',
        description: 'Buka referensi cepat kode perilaku, skor global, dan proses MI sebelum mulai berlatih.',
      },
      {
        target: 'beranda-statistik',
        title: 'Ringkasan Latihan',
        description: 'Pantau jumlah sesi selesai, skenario yang sudah dicoba, total durasi, dan kelas aktif.',
      },
      {
        target: 'beranda-agenda',
        title: 'Agenda Latihan Kelas',
        description: 'Lihat linimasa tenggat tugas kelas dalam rentang 14 hari dan klik pil latihan untuk membuka briefing.',
      },
      {
        target: 'beranda-kelas',
        title: 'Kegiatan Kelas',
        description: 'Daftar latihan dari kelas yang diikuti beserta tenggat dan akses cepat ke briefing.',
      },
      {
        target: 'beranda-riwayat',
        title: 'Riwayat Terakhir',
        description: 'Akses langsung tiga sesi terakhir untuk meninjau hasil evaluasi otomatis.',
      },
      {
        target: 'nav-latihan-mandiri',
        title: 'Menu Latihan Mandiri',
        description: 'Ingin berlatih kapan saja? Buka menu ini untuk memilih skenario dari katalog umum.',
      },
      {
        target: 'nav-kelas-saya',
        title: 'Menu Kelas',
        description: 'Latihan dari dosen ada di sini, lengkap dengan tenggatnya. Buka kelas lalu pilih latihan yang ditetapkan.',
      },
      {
        target: 'nav-riwayat',
        title: 'Menu Riwayat',
        description: 'Hasil evaluasi, transkrip, dan tombol untuk melanjutkan atau mengulang sesi ada di menu ini.',
      },
      {
        target: 'nav-panduan-miti',
        title: 'Menu Panduan di Sidebar',
        description: 'Halaman Panduan MITI juga bisa dibuka kapan saja dari bagian bawah menu samping.',
      },
    ],
  },
  {
    match: (path) => path === '/latihan-mandiri',
    label: 'Latihan Mandiri',
    steps: [
      {
        target: 'nav-latihan-mandiri',
        title: 'Menu Latihan Mandiri',
        description: 'Halaman ini selalu bisa dibuka lewat menu Latihan Mandiri di sidebar.',
      },
      {
        target: 'katalog-header',
        title: 'Latihan Mandiri',
        description: 'Pilih skenario bebas untuk berlatih kapan saja. Hasil latihan mandiri bersifat privat dan bukan nilai akhir.',
      },
      {
        target: 'katalog-filter',
        title: 'Cari & Saring Skenario',
        description: 'Temukan kasus berdasarkan judul, nama klien, atau status apakah sudah pernah dicoba.',
      },
      {
        target: 'katalog-daftar',
        title: 'Kartu Skenario Kasus',
        description: 'Setiap kartu menampilkan profil singkat klien dan target perubahan. Klik untuk masuk ke halaman briefing.',
      },
    ],
  },
  {
    match: (path) => /^\/latihan-mandiri\/[^/]+\/briefing$/.test(path),
    label: 'Briefing',
    steps: [
      {
        target: 'briefing-profil',
        title: 'Profil & Ringkasan Klien',
        description: 'Pelajari identitas klien, target perubahan, dan latar situasi sebelum percakapan dimulai.',
      },
      {
        target: 'briefing-alur',
        title: 'Alur Sesi Simulasi',
        description: 'Ikuti panduan singkat langkah persiapan dan jalannya percakapan bersama klien virtual.',
      },
      {
        target: 'briefing-aksi',
        title: 'Mulai atau Lanjutkan Sesi',
        description: 'Pilih memulai percakapan baru atau melanjutkan sesi yang masih berjalan (sesi yang sudah berakhir tidak bisa dilanjutkan), lalu lakukan cek perangkat sebelum masuk ruang simulasi.',
      },
    ],
  },
  {
    match: (path) => /^\/simulasi\/[^/]+$/.test(path),
    label: 'Ruang Simulasi',
    steps: [
      {
        target: 'sim-input',
        title: 'Bicara atau Ketik',
        description: 'Ketik respons lalu kirim, atau tekan mikrofon untuk bicara (satu rekaman = satu giliran). Saat merekam: ✕ membatalkan, ■ menyelesaikan dan memasukkan teksnya ke kolom untuk diperiksa, tombol kirim langsung mengirim suara.',
      },
      {
        target: 'sim-info',
        title: 'Klien',
        description: 'Lihat kembali profil singkat klien kapan saja selama percakapan.',
      },
      {
        target: 'sim-kamera',
        title: 'Kamera',
        description: 'Kamera hanya dipakai untuk mengamati ekspresi wajah sebagai bahan evaluasi. Kamera boleh dimatikan.',
      },
      {
        target: 'sim-transkrip',
        title: 'Transkrip',
        description: 'Buka riwayat percakapan yang sedang berjalan.',
      },
      {
        target: 'sim-waktu',
        title: 'Waktu Sesi',
        description: 'Waktu berjalan sesuai jam sebenarnya, tetap berjalan walau halaman dimuat ulang. Bila tidak ada pesan terkirim selama {menit} menit, sesi berakhir otomatis dan tidak bisa dilanjutkan.',
      },
      {
        target: 'sim-akhiri',
        title: 'Akhiri Sesi',
        description: 'Akhiri sesi bila percakapan sudah cukup, lalu lihat evaluasinya. Sesi tidak wajib mencapai tahap perencanaan.',
      },
    ],
  },
  {
    match: (path) => path === '/kelas-saya',
    label: 'Kelas',
    steps: [
      {
        target: 'nav-kelas-saya',
        title: 'Menu Kelas',
        description: 'Latihan dari dosen ada di menu Kelas pada sidebar.',
      },
      {
        target: 'kelas-ringkasan',
        title: 'Ringkasan Kelas',
        description: 'Lihat jumlah kelas aktif, progres latihan yang selesai, dan tenggat pengumpulan terdekat.',
      },
      {
        target: 'kelas-filter',
        title: 'Cari & Urutkan Kelas',
        description: 'Saring kelas berdasarkan tahun akademik, nama dosen, atau urutkan menurut tenggat terdekat.',
      },
      {
        target: 'kelas-daftar',
        title: 'Daftar Kelas',
        description: 'Pilih salah satu kartu kelas untuk melihat daftar latihan yang ditetapkan oleh dosen.',
      },
    ],
  },
  {
    match: (path) => /^\/kelas-saya\/[^/]+$/.test(path),
    label: 'Detail Kelas',
    steps: [
      {
        target: 'detail-kelas-header',
        title: 'Identitas Kelas',
        description: 'Menampilkan nama kelas, tahun akademik, dan dosen pengampu.',
      },
      {
        target: 'detail-kelas-ringkasan',
        title: 'Progres & Tenggat',
        description: 'Pantau jumlah latihan yang sudah diselesaikan, tenggat terdekat, dan total percobaan di kelas ini.',
      },
      {
        target: 'detail-kelas-daftar',
        title: 'Latihan yang Ditetapkan',
        description: 'Klik latihan pada daftar ini untuk membuka briefing dan mulai mengerjakan tugas kelas.',
      },
    ],
  },
  {
    match: (path) => path === '/riwayat',
    label: 'Riwayat',
    steps: [
      {
        target: 'nav-riwayat',
        title: 'Menu Riwayat',
        description: 'Semua sesi latihan, mandiri maupun kelas, ada di menu Riwayat pada sidebar.',
      },
      {
        target: 'riwayat-statistik',
        title: 'Statistik Sesi',
        description: 'Ringkasan total sesi yang tercatat, selesai, sudah dievaluasi, serta akumulasi waktu latihan.',
      },
      {
        target: 'riwayat-filter',
        title: 'Saring Riwayat',
        description: 'Filter daftar berdasarkan jenis latihan (Mandiri atau Kelas) maupun kata kunci skenario atau klien.',
      },
      {
        target: 'riwayat-daftar',
        title: 'Daftar Sesi Latihan',
        description: 'Setiap baris mengelompokkan percobaan per skenario. Klik untuk membuka hasil evaluasi lengkapnya.',
      },
    ],
  },

  // --- Dosen ---
  {
    match: (path) => path === '/dosen',
    label: 'Beranda Dosen',
    steps: [
      {
        target: 'beranda-panduan',
        title: 'Panduan MITI 4.2.1',
        description: 'Referensi cepat kode perilaku, skor global, dan proses MI yang menjadi acuan evaluasi sesi mahasiswa.',
      },
      {
        target: 'dosen-statistik',
        title: 'Ringkasan Kelas & Tinjauan',
        description: 'Pantau jumlah kelas yang diampu, mahasiswa terdaftar, sesi selesai 7 hari terakhir, dan sesi yang menunggu tinjauan.',
      },
      {
        target: 'dosen-kelas',
        title: 'Kelas yang Diampu',
        description: 'Pilih kartu kelas untuk menugaskan skenario latihan, mengatur tenggat, dan memantau progres mahasiswa.',
      },
      {
        target: 'dosen-tinjauan',
        title: 'Antrean Perlu Tinjauan',
        description: 'Daftar sesi mahasiswa yang sudah selesai namun belum ditandai tinjauannya. Klik untuk langsung memeriksa hasil sesi.',
      },
      {
        target: 'nav-dosen-kelas',
        title: 'Menu Kelas',
        description: 'Untuk menugaskan latihan, mengatur tenggat, dan memantau progres mahasiswa, buka menu Kelas.',
      },
      {
        target: 'nav-dosen-skenario',
        title: 'Menu Skenario',
        description: 'Untuk membuat atau mengubah skenario klien virtual, buka menu Skenario.',
      },
      {
        target: 'nav-panduan-miti',
        title: 'Menu Panduan di Sidebar',
        description: 'Halaman Panduan MITI selalu bisa dibuka kapan saja dari bagian bawah menu samping.',
      },
    ],
  },
  {
    match: (path) => path === '/dosen/kelas',
    label: 'Kelas Dosen',
    steps: [
      {
        target: 'nav-dosen-kelas',
        title: 'Menu Kelas',
        description: 'Daftar kelas yang diampu selalu bisa dibuka dari menu Kelas.',
      },
      {
        target: 'dosen-kelas-ringkasan',
        title: 'Ringkasan Seluruh Kelas',
        description: 'Lihat total kelas, latihan yang ditugaskan, penyelesaian mahasiswa, serta jumlah sesi yang perlu ditinjau.',
      },
      {
        target: 'dosen-kelas-daftar',
        title: 'Daftar Kelas',
        description: 'Urutkan kelas menurut tenggat atau nama, lalu klik kelas untuk mengelola penugasan latihan.',
      },
    ],
  },
  {
    match: (path) => /^\/dosen\/kelas\/[^/]+$/.test(path),
    label: 'Detail Kelas',
    steps: [
      {
        target: 'dosen-detail-header',
        title: 'Identitas Kelas',
        description: 'Menampilkan nama kelas dan tahun akademik tempat latihan dan mahasiswa dikelola.',
      },
      {
        target: 'dosen-detail-ringkasan',
        title: 'Statistik Kelas',
        description: 'Ringkasan jumlah mahasiswa, latihan aktif, progres pengerjaan, dan sesi yang menunggu tinjauan.',
      },
      {
        target: 'dosen-detail-tabs',
        title: 'Tab Latihan & Mahasiswa',
        description: 'Pindah antara daftar penugasan latihan dan tabel progres keseluruhan tiap mahasiswa di kelas ini.',
      },
      {
        target: 'dosen-detail-isi',
        title: 'Kelola Penugasan',
        description: 'Tambahkan skenario latihan ke kelas, atur tenggat, kunci pengumpulan, batas percobaan, dan jumlah sesi per percobaan, atau buka hasil per mahasiswa.',
      },
    ],
  },
  {
    match: (path) => /^\/dosen\/kelas\/[^/]+\/latihan\/[^/]+$/.test(path),
    label: 'Aktivitas Latihan',
    steps: [
      {
        target: 'dosen-aktivitas-header',
        title: 'Ringkasan Tugas Latihan',
        description: 'Menampilkan judul skenario, kelas, tenggat pengumpulan, serta jumlah mahasiswa yang sudah menyelesaikan.',
      },
      {
        target: 'dosen-aktivitas-daftar',
        title: 'Status & Tinjauan Mahasiswa',
        description: 'Cari atau saring mahasiswa. Klik nama mahasiswa untuk melihat percobaan dan sesinya, lengkap dengan skor R:Q, %CR, dan nilai, lalu buka sesi untuk memberi nilai dan catatan. Bila tenggat sudah lewat atau seluruh percobaan mahasiswa terpakai (misalnya sesinya terus gagal karena gangguan internet), tombol Atur khusus muncul untuk memberi tenggat atau batas percobaan khusus.',
      },
    ],
  },
  {
    match: (path) => path === '/dosen/skenario',
    label: 'Skenario',
    steps: [
      {
        target: 'nav-dosen-skenario',
        title: 'Menu Skenario',
        description: 'Skenario buatan sendiri ada di menu Skenario pada sidebar.',
      },
      {
        target: 'dosen-skenario-header',
        title: 'Skenario Buatan Sendiri',
        description: 'Kelola skenario klien virtual buatan sendiri atau tekan Buat skenario untuk merancang kasus baru.',
      },
      {
        target: 'dosen-skenario-daftar',
        title: 'Cari & Ubah Skenario',
        description: 'Lihat apakah skenario khusus kelas atau sudah masuk katalog latihan mandiri, lalu klik Ubah untuk menyunting.',
      },
    ],
  },
  {
    match: (path) => path === '/dosen/skenario/baru' || /^\/dosen\/skenario\/[^/]+$/.test(path),
    label: 'Form Skenario',
    steps: [
      {
        target: 'dosen-form-stepper',
        title: 'Tahapan Penyusunan Skenario',
        description: 'Ikuti langkah berurutan mulai dari identitas dasar klien, kasus, fakta tersembunyi, hingga pratinjau akhir.',
      },
      {
        target: 'dosen-form-isian',
        title: 'Isian & Visibilitas Data',
        description: 'Setiap kolom menandai mana yang tampil ke mahasiswa saat briefing dan mana yang dirahasiakan untuk simulasi.',
      },
      {
        target: 'dosen-form-aksi',
        title: 'Navigasi & Simpan',
        description: 'Berpindah antar langkah atau simpan skenario langsung dari bilah bawah ini.',
      },
    ],
  },

  // --- Admin ---
  {
    match: (path) => path === '/admin/pengguna',
    label: 'Pengguna',
    steps: [
      {
        target: 'nav-pengguna',
        title: 'Menu Pengguna',
        description: 'Kelola akun mahasiswa dan dosen lewat menu Pengguna.',
      },
      {
        target: 'nav-kelas',
        title: 'Menu Kelas',
        description: 'Untuk membuat kelas dan mengatur anggotanya, buka menu Kelas.',
      },
      {
        target: 'admin-pengguna-header',
        title: 'Kelola Akun Pengguna',
        description: 'Buat akun mahasiswa atau dosen baru lewat tombol Tambah; sistem akan menghasilkan tautan aktivasi satu kali.',
      },
      {
        target: 'admin-pengguna-filter',
        title: 'Cari & Filter Pengguna',
        description: 'Temukan akun berdasarkan nama, email, NPM/NIP, peran, atau status aktivasi.',
      },
      {
        target: 'admin-pengguna-tabel',
        title: 'Daftar & Aksi Akun',
        description: 'Periksa status aktivasi setiap akun dan gunakan menu aksi baris untuk kirim ulang aktivasi atau reset kata sandi.',
      },
    ],
  },
  {
    match: (path) => path === '/admin/kelas',
    label: 'Kelas Admin',
    steps: [
      {
        target: 'nav-kelas',
        title: 'Menu Kelas',
        description: 'Halaman ini selalu bisa dibuka lewat menu Kelas pada sidebar.',
      },
      {
        target: 'admin-kelas-header',
        title: 'Manajemen Kelas',
        description: 'Tambahkan kelas baru atau klik baris kelas untuk mengatur anggota dosen dan mahasiswanya.',
      },
      {
        target: 'admin-kelas-ringkasan',
        title: 'Ringkasan Status Kelas',
        description: 'Pantau jumlah kelas aktif, nonaktif, dan cakupan tahun akademik yang terdaftar.',
      },
      {
        target: 'admin-kelas-filter',
        title: 'Cari & Saring Kelas',
        description: 'Cari nama kelas atau tahun akademik, serta filter menurut status aktif atau nonaktif.',
      },
      {
        target: 'admin-kelas-tabel',
        title: 'Daftar Kelas',
        description: 'Klik salah satu kelas untuk mengelola anggota atau mengubah nama/status kelas.',
      },
    ],
  },
  {
    match: (path) => /^\/admin\/kelas\/[^/]+$/.test(path),
    label: 'Detail Kelas',
    steps: [
      {
        target: 'admin-detail-header',
        title: 'Info & Status Kelas',
        description: 'Lihat jumlah dosen dan mahasiswa terdaftar, ubah nama/tahun akademik, atau nonaktifkan kelas jika sudah selesai.',
      },
      {
        target: 'admin-detail-tabs',
        title: 'Tab Anggota & Penambahan',
        description: 'Pindah antara daftar anggota saat ini dan pemilih untuk menambahkan mahasiswa atau dosen ke kelas.',
      },
      {
        target: 'admin-detail-isi',
        title: 'Kelola Anggota Kelas',
        description: 'Lihat daftar anggota terdaftar, keluarkan anggota bila perlu, atau pilih akun baru untuk dimasukkan.',
      },
    ],
  },

  // --- Halaman Bersama ---
  {
    match: (path) => /^\/evaluasi\/[^/]+$/.test(path),
    label: 'Evaluasi',
    steps: [
      {
        target: 'evaluasi-header',
        title: 'Ringkasan Sesi',
        description: 'Lihat informasi klien, target perubahan, durasi sesi, serta panel tinjauan dosen atau aksi lanjutan.',
      },
      {
        target: 'evaluasi-penilaian',
        title: 'Beri Nilai Sesi',
        description: 'Isi nilai 0 sampai 100 (wajib) dan catatan (opsional), lalu simpan. Mahasiswa melihat keduanya. Satu dosen hanya menilai satu sesi per mahasiswa untuk satu tugas.',
      },
      {
        target: 'evaluasi-nilai-dosen',
        title: 'Nilai dan Catatan Dosen',
        description: 'Nilai dan catatan dari dosen untuk sesi ini; kartunya kosong sampai dosen menilai. Bila lebih dari satu dosen menilai, ditampilkan rata-rata beserta rincian tiap dosen.',
      },
      {
        target: 'evaluasi-tabs',
        title: 'Navigasi Hasil Evaluasi',
        description: 'Pindah antar tab untuk melihat Ringkasan skor, Detail kode MITI, Proses MI, Suara & wajah, hingga Transkrip lengkap.',
      },
      {
        target: 'evaluasi-konten',
        title: 'Isi Evaluasi & Bukti Giliran',
        description: 'Setiap penilaian dilengkapi bukti nomor giliran yang bisa diklik untuk langsung melompat ke transkrip.',
      },
    ],
  },
  {
    match: (path) => path === '/panduan-miti',
    label: 'Panduan MITI',
    steps: [
      {
        target: 'miti-header',
        title: 'Referensi MITI 4.2.1',
        description: 'Halaman ini merangkum acuan evaluasi SafeSesi berdasarkan MITI Coding Manual 4.2.1.',
      },
      {
        target: 'miti-tabs',
        title: 'Pilih Bagian Panduan',
        description: 'Buka tab Ringkasan, Kode Perilaku, Skor & Ukuran, atau Proses MI sesuai hal yang ingin dipelajari.',
      },
      {
        target: 'miti-content',
        title: 'Detail Aturan & Ambang Acuan',
        description: 'Pelajari arti tiap kode perilaku, rumus %CR dan R:Q, serta batas durasi sesi sebagai acuan membaca evaluasi.',
      },
    ],
  },
  {
    match: (path) => path === '/profil',
    label: 'Profil',
    steps: [
      {
        target: 'profil-header',
        title: 'Profil Akun',
        description: 'Menampilkan nama, email, peran akun, dan status aktivasi akun SafeSesi.',
      },
      {
        target: 'profil-data',
        title: 'Data Identitas & Keamanan',
        description: 'Periksa identitas akun serta riwayat aktivasi, dan ubah kata sandi secara mandiri di kartu Keamanan.',
      },
      {
        target: 'profil-kelas',
        title: 'Kelas Terhubung',
        description: 'Daftar kelas yang terhubung dengan akun.',
      },
    ],
  },
]

export function getTourForPath(pathname) {
  return TOURS.find((tour) => tour.match(pathname)) ?? null
}

export function isSimTourPath(pathname) {
  return /^\/simulasi\/[^/]+$/.test(pathname)
}

export function isHomeTourPath(pathname, role) {
  if (role === 'lecturer') return pathname === '/dosen'
  if (role === 'admin') return pathname === '/admin/pengguna'
  return pathname === '/' || pathname === '/beranda'
}

const SEEN_PREFIX = { home: 'safesesi_home_tour_seen:', sim: 'safesesi_sim_tour_seen:' }
const JUST_ACTIVATED_KEY = 'safesesi_just_activated'

export function markJustActivated() {
  try {
    localStorage.setItem(JUST_ACTIVATED_KEY, '1')
  } catch {
    // penyimpanan ditolak browser
  }
}

// kind: 'home' (beranda tiap peran) atau 'sim' (ruang simulasi); masing-masing sekali per akun.
export function consumeAutoTourEligibility(userId, kind = 'home') {
  if (!userId) return false
  try {
    if (kind === 'home' && localStorage.getItem(JUST_ACTIVATED_KEY) === '1') {
      localStorage.removeItem(JUST_ACTIVATED_KEY)
      localStorage.removeItem(`${SEEN_PREFIX.home}${userId}`)
    }
    return localStorage.getItem(`${SEEN_PREFIX[kind]}${userId}`) !== '1'
  } catch {
    return false
  }
}

export function markAutoTourSeen(userId, kind = 'home') {
  if (!userId) return
  try {
    localStorage.setItem(`${SEEN_PREFIX[kind]}${userId}`, '1')
  } catch {
    // penyimpanan ditolak browser
  }
}
