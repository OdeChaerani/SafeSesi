import { ALLOW_TYPING } from '../../config'
import { SHORT_SESSION_S, LIMITED_SESSION_S } from '../../utils/evaluationShared'
// Definisi langkah Panduan Fitur untuk semua peran (Mahasiswa, Dosen, Admin).
// Setiap langkah menunjuk elemen lewat atribut [data-tour="..."]. Langkah yang elemennya belum tampil dilewati otomatis.

const SHORT_MIN = SHORT_SESSION_S / 60
const LIMITED_MIN = LIMITED_SESSION_S / 60

// Pengenalan menu samping dan bilah atas, ringkas, dipakai di beranda tiap peran.
const LAYOUT_STEPS = [
  {
    target: 'sidebar',
    title: 'Menu Utama',
    description: 'Klik menu untuk berpindah halaman. Tombol garis tiga memperlebar atau memperkecil menu.',
  },
  {
    target: 'topbar-kanan',
    title: 'Teks, Tema, dan Akun',
    description: 'Ikon Tt mengatur ukuran teks. Matahari dan bulan mengganti tampilan terang atau gelap. Klik nama untuk membuka Profil atau keluar.',
  },
]

const TOURS = [
  // --- Mahasiswa ---
  {
    match: (path) => path === '/' || path === '/beranda',
    label: 'Beranda',
    steps: [
      {
        target: 'beranda-panduan',
        title: 'Panduan MITI 4.2.1',
        description: 'Baca ringkasan kode perilaku, skor global, dan proses MI sebelum berlatih.',
      },
      {
        target: 'beranda-statistik',
        title: 'Ringkasan Latihan',
        description: 'Lihat jumlah sesi selesai, skenario yang sudah dicoba, total waktu latihan, dan kelas aktif.',
      },
      {
        target: 'beranda-agenda',
        title: 'Agenda Latihan Kelas',
        description: 'Tenggat tugas kelas dalam 14 hari ke depan. Klik latihan untuk membuka briefing.',
      },
      {
        target: 'beranda-kelas',
        title: 'Kegiatan Kelas',
        description: 'Latihan dari kelas yang diikuti beserta tenggatnya. Klik untuk membuka briefing.',
      },
      {
        target: 'beranda-riwayat',
        title: 'Riwayat Terakhir',
        description: 'Tiga sesi terakhir. Klik untuk melihat hasil evaluasinya.',
      },
      ...LAYOUT_STEPS,
    ],
  },
  {
    match: (path) => path === '/latihan-mandiri',
    label: 'Latihan Mandiri',
    steps: [
      {
        target: 'katalog-filter',
        title: 'Cari Skenario',
        description: 'Cari skenario berdasarkan judul atau nama klien, atau saring yang sudah dan belum dicoba.',
      },
      {
        target: 'katalog-daftar',
        title: 'Daftar Skenario',
        description: 'Tiap kartu berisi profil singkat klien dan target perubahan. Klik untuk membuka briefing.',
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
        description: 'Baca identitas klien, target perubahan, dan latar situasinya sebelum mulai.',
      },
      {
        target: 'briefing-catatan',
        title: 'Catatan Sesi Sebelumnya',
        description: 'Muncul saat memilih melanjutkan sesi. Berisi topik yang sudah dibahas, supaya percakapan bisa disambung.',
      },
      {
        target: 'briefing-alur',
        title: 'Alur Sesi Simulasi',
        description: 'Langkah singkat dari persiapan sampai percakapan selesai.',
      },
      {
        target: 'briefing-aksi',
        title: 'Mulai atau Lanjutkan Sesi',
        description: 'Mulai percakapan baru, atau lanjutkan sesi yang masih berjalan. Sebelum masuk, perangkat dicek dulu.',
      },
    ],
  },
  {
    match: (path) => /^\/simulasi\/[^/]+$/.test(path),
    label: 'Ruang Simulasi',
    steps: [
      {
        target: 'sim-input',
        round: !ALLOW_TYPING, // sorotan melingkar mengikuti tombol mikrofon
        title: ALLOW_TYPING ? 'Bicara atau Ketik' : 'Bicara',
        description: ALLOW_TYPING
          ? 'Ketik lalu kirim, atau tekan mikrofon untuk bicara. Rekaman tidak berhenti sendiri. Saat merekam, ✕ membatalkan, ■ mengubah suara jadi teks untuk diperiksa dulu, dan tombol kirim langsung mengirim. Satu rekaman dihitung satu giliran.'
          : 'Tekan mikrofon untuk mulai bicara. Tekan tombol centang untuk menyelesaikan dan mengirim rekaman, atau tombol ✕ di sebelah kiri untuk membuangnya. Satu rekaman dihitung satu giliran.',
      },
      {
        target: 'sim-info',
        title: 'Klien',
        description: 'Tekan untuk melihat profil klien kapan saja selama percakapan.',
      },
      {
        target: 'sim-kamera',
        title: 'Kamera',
        description: 'Tekan untuk membuka pratinjau kamera. Kamera hanya membaca ekspresi wajah untuk bahan evaluasi.',
      },
      {
        target: 'sim-transkrip',
        title: 'Transkrip',
        description: 'Buka untuk melihat seluruh percakapan. Ucapan klien terbaru juga tampil di gelembung dekat avatar tanpa perlu membuka transkrip.',
      },
      {
        target: 'sim-waktu',
        title: 'Waktu Sesi',
        description: `Durasi selama sesi berjalan. Bila tidak ada pesan selama {menit} menit, sesi berakhir sendiri.\n\nLama sesi memengaruhi evaluasi:\nSesi ${SHORT_MIN} menit atau kurang hanya dinilai kode perilakunya.\nSesi di bawah ${LIMITED_MIN} menit, skor globalnya perlu ditafsirkan dengan hati-hati.`,
      },
      {
        target: 'sim-akhiri',
        title: 'Akhiri Sesi',
        description: 'Tekan untuk menutup sesi, lalu lihat evaluasi dari percakapan yang sudah berjalan. Saat percakapan menunjukkan tanda-tanda selesai, saran untuk mengakhiri sesi akan muncul di tombol ini. Sesi tidak harus sampai tahap perencanaan.',
      },
    ],
  },
  {
    match: (path) => path === '/kelas-saya',
    label: 'Kelas',
    steps: [
      {
        target: 'kelas-ringkasan',
        title: 'Ringkasan Kelas',
        description: 'Jumlah kelas aktif, latihan yang selesai, dan tenggat terdekat.',
      },
      {
        target: 'kelas-filter',
        title: 'Cari & Urutkan Kelas',
        description: 'Cari kelas berdasarkan tahun akademik atau nama dosen, atau urutkan menurut tenggat.',
      },
      {
        target: 'kelas-daftar',
        title: 'Daftar Kelas',
        description: 'Klik kelas untuk melihat latihan dari dosen.',
      },
    ],
  },
  {
    match: (path) => /^\/kelas-saya\/[^/]+$/.test(path),
    label: 'Detail Kelas',
    steps: [
      {
        target: 'detail-kelas-ringkasan',
        title: 'Progres & Tenggat',
        description: 'Jumlah latihan yang selesai, tenggat terdekat, dan total percobaan di kelas ini.',
      },
      {
        target: 'detail-kelas-cari',
        title: 'Cari dan Urutkan',
        description: 'Cari latihan menurut judul atau nama klien, atau urutkan menurut tenggat. Muncul bila kelas punya lebih dari satu latihan.',
      },
      {
        target: 'detail-kelas-daftar',
        title: 'Latihan Kelas',
        description: 'Klik Mulai latihan untuk membuka briefing. Latihan bertanda Ditutup tidak bisa dimulai lagi; klik Lihat hasil untuk membuka hasilnya.',
      },
    ],
  },
  {
    match: (path) => path === '/riwayat',
    label: 'Riwayat',
    steps: [
      {
        target: 'riwayat-statistik',
        title: 'Statistik Sesi',
        description: 'Jumlah sesi, sesi selesai, sesi yang sudah dievaluasi, dan total waktu latihan.',
      },
      {
        target: 'riwayat-filter',
        title: 'Saring Riwayat',
        description: 'Saring menurut jenis latihan (Mandiri atau Kelas), atau cari nama skenario atau klien.',
      },
      {
        target: 'riwayat-daftar',
        title: 'Daftar Sesi Latihan',
        description: 'Sesi dikelompokkan per skenario. Klik Detail untuk melihat hasil evaluasinya. Menghapus riwayat dilakukan dari halaman detail.',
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
        description: 'Ringkasan kode perilaku, skor global, dan proses MI yang dipakai untuk menilai sesi mahasiswa.',
      },
      {
        target: 'dosen-statistik',
        title: 'Ringkasan',
        description: 'Jumlah kelas, mahasiswa, sesi selesai dalam 7 hari terakhir, dan sesi yang belum ditinjau.',
      },
      {
        target: 'dosen-kelas',
        title: 'Kelas yang Diampu',
        description: 'Klik kelas untuk menugaskan latihan, mengatur tenggat, dan melihat progres mahasiswa.',
      },
      {
        target: ['dosen-tinjauan', 'dosen-tinjauan-baris'],
        title: 'Sesi Belum Ditinjau',
        description: 'Sesi mahasiswa yang belum ditinjau. Klik untuk melihat hasilnya.',
      },
      ...LAYOUT_STEPS,
    ],
  },
  {
    match: (path) => path === '/dosen/kelas',
    label: 'Kelas Dosen',
    steps: [
      {
        target: 'dosen-kelas-ringkasan',
        title: 'Ringkasan Seluruh Kelas',
        description: 'Jumlah kelas, latihan yang ditugaskan, mahasiswa yang selesai, dan sesi yang belum ditinjau.',
      },
      {
        target: 'dosen-kelas-urut',
        title: 'Cari dan Urutkan Kelas',
        description: 'Cari kelas menurut nama atau tahun akademik, lalu urutkan menurut tenggat terdekat atau terjauh.',
      },
      {
        target: 'dosen-kelas-daftar',
        title: 'Daftar Kelas',
        description: 'Semua kelas yang diampu. Klik salah satu untuk menugaskan latihan dan melihat progres mahasiswa.',
      },
    ],
  },
  {
    match: (path) => /^\/dosen\/kelas\/[^/]+$/.test(path),
    label: 'Detail Kelas',
    steps: [
      {
        target: 'dosen-detail-ringkasan',
        title: 'Statistik Kelas',
        description: 'Jumlah mahasiswa, latihan aktif, progres, dan sesi yang belum ditinjau.',
      },
      {
        target: 'dosen-detail-tabs',
        title: 'Tab Latihan dan Mahasiswa',
        description: 'Pindah antara daftar latihan dan tabel nilai tiap mahasiswa.',
      },
      {
        target: 'dosen-detail-cari',
        title: 'Cari, Urutkan, dan Tambah Latihan',
        description: 'Cari latihan berdasarkan judul atau nama klien, urutkan menurut tenggat, atau tambah latihan ke kelas lewat tombol di ujung kanan.',
      },
      {
        target: 'dosen-detail-latihan',
        title: 'Daftar Latihan',
        description: 'Tiap kartu berlabel Latihan 1, 2, 3 menurut urutan ditugaskan. Klik Lihat progres untuk melihat hasil tiap mahasiswa. Klik menu titik tiga, lalu Atur latihan untuk mengubah tenggat dan jumlah sesi per percobaan.',
      },
      {
        target: 'dosen-mahasiswa-cari',
        title: 'Cari, Saring, dan Unduh Rekap',
        description: 'Di tab Mahasiswa: cari nama atau NPM, saring menurut status penilaian, dan pilih tampilan nilai (rata-rata saja, atau juga nilai tiap dosen). Unduh rekap menyimpan nilai seluruh kelas sebagai Excel, CSV, atau PDF.',
      },
      {
        target: 'dosen-mahasiswa-tabel',
        title: 'Nilai Tiap Latihan',
        description: 'Satu kolom per latihan dan satu kolom rata-rata. Latihan yang belum dinilai tidak dihitung sebagai 0. Klik Detail untuk melihat nilai dan sesi satu mahasiswa.',
      },
    ],
  },
  {
    match: (path) => /^\/dosen\/kelas\/[^/]+\/latihan\/[^/]+$/.test(path),
    label: 'Aktivitas Latihan',
    steps: [
      {
        target: 'dosen-aktivitas-header',
        title: 'Ringkasan Latihan',
        description: 'Judul skenario, kelas, tenggat, dan jumlah mahasiswa yang sudah selesai.',
      },
      {
        target: 'dosen-aktivitas-daftar',
        title: 'Mahasiswa',
        description: 'Cari atau saring mahasiswa. Tinjau membuka sesi terakhirnya untuk memberi nilai dan catatan. Unduh rekap menyimpan nilai latihan ini sebagai Excel, CSV, atau PDF. Atur khusus memberi tenggat atau percobaan tambahan kepada mahasiswa yang dipilih.',
      },
    ],
  },
  {
    match: (path) => /^\/dosen\/kelas\/[^/]+\/mahasiswa\/[^/]+$/.test(path),
    label: 'Nilai Mahasiswa',
    steps: [
      {
        target: 'dosen-mahasiswa-header',
        title: 'Ringkasan Mahasiswa',
        description: 'Nama, NPM, kelas, dan rata-rata nilai dari latihan yang sudah dinilai.',
      },
      {
        target: 'dosen-mahasiswa-latihan',
        title: 'Nilai Tiap Latihan',
        description: 'Status, jumlah sesi, sesi terakhir, dan nilai tiap latihan. Bila kelas dinilai lebih dari satu dosen, pilih tampilan rata-rata saja atau juga nilai tiap dosen. Tinjau membuka sesi terakhir untuk memberi atau mengubah nilai.',
      },
    ],
  },
  {
    match: (path) => path === '/dosen/skenario',
    label: 'Skenario',
    steps: [
      {
        target: 'dosen-skenario-cari',
        title: 'Cari, Saring, dan Buat Skenario',
        description: 'Cari skenario berdasarkan judul atau nama klien, lalu saring menurut jenis (Katalog atau Kelas). Tombol Buat skenario untuk membuat kasus baru.',
      },
      {
        target: 'dosen-skenario-kartu',
        title: 'Daftar Skenario',
        description: 'Tiap kartu menunjukkan skenario itu untuk kelas atau sudah masuk katalog, dan dipakai berapa kelas. Klik Ubah untuk menyunting.',
      },
    ],
  },
  {
    match: (path) => path === '/dosen/skenario/baru' || /^\/dosen\/skenario\/[^/]+$/.test(path),
    label: 'Form Skenario',
    steps: [
      {
        target: 'dosen-form-stepper',
        title: 'Langkah Pengisian',
        description: 'Skenario diisi lewat lima tab: Persona, Kasus, Info tersembunyi, Kondisi awal, dan Tinjau dan simpan. Klik tab untuk berpindah. Centang hijau berarti tab itu sudah lengkap.',
      },
      {
        target: 'dosen-form-intro',
        title: 'Penjelasan Tiap Tab',
        description: 'Baca penjelasan ini sebelum mengisi. Isinya menerangkan fungsi tab itu dan bagian mana yang dilihat mahasiswa.',
      },
      {
        target: 'dosen-form-isian',
        title: 'Bagian yang Diisi',
        description: 'Isi kolom di sini. Kolom bertanda Wajib harus diisi sebelum bisa lanjut.',
      },
      {
        target: 'dosen-form-pratinjau',
        title: 'Pratinjau',
        description: 'Tampilan briefing yang akan dilihat mahasiswa, berubah mengikuti isian. Info tersembunyi tidak ikut tampil.',
      },
      {
        target: 'dosen-form-aksi',
        title: 'Sebelumnya, Lanjut, dan Simpan',
        description: 'Pindah ke tab sebelumnya atau berikutnya lewat tombol di bilah bawah. Di tab terakhir, tombol ini menyimpan skenario.',
      },
    ],
  },

  // --- Admin ---
  {
    match: (path) => path === '/admin/pengguna',
    label: 'Pengguna',
    steps: [
      {
        target: 'admin-pengguna-statistik',
        title: 'Ringkasan Akun',
        description: 'Jumlah akun, mahasiswa, dosen, dan akun yang belum diaktifkan.',
      },
      {
        target: 'admin-pengguna-permintaan',
        title: 'Permintaan Atur Ulang',
        description: 'Pengguna yang lupa kata sandi muncul di sini. Klik Terbitkan tautan lalu sampaikan tautannya ke pengguna, atau Tolak bila tidak perlu.',
      },
      {
        target: 'admin-pengguna-filter',
        title: 'Cari, Filter, dan Tambah',
        description: 'Cari akun berdasarkan nama, email, NPM/NIP, peran, atau status. Tombol Tambah membuat akun baru dan menghasilkan satu tautan aktivasi.',
      },
      {
        target: 'admin-pengguna-tabel',
        title: 'Daftar Akun',
        description: 'Lihat status tiap akun. Buka menu di ujung baris untuk mengubah data dan foto, mengirim ulang aktivasi, mengatur ulang kata sandi, atau menghapus akun.',
      },
      ...LAYOUT_STEPS,
    ],
  },
  {
    match: (path) => path === '/admin/kelas',
    label: 'Kelas Admin',
    steps: [
      {
        target: 'admin-kelas-ringkasan',
        title: 'Ringkasan Status Kelas',
        description: 'Jumlah kelas aktif, kelas nonaktif, dan tahun akademik.',
      },
      {
        target: 'admin-kelas-filter',
        title: 'Cari, Saring, dan Tambah Kelas',
        description: 'Cari kelas, saring menurut status, atau tambah kelas baru lewat tombol di ujung kanan.',
      },
      {
        target: 'admin-kelas-tabel',
        title: 'Daftar Kelas',
        description: 'Klik kelas untuk mengatur anggota, nama, atau statusnya.',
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
        description: 'Jumlah dosen dan mahasiswa. Nama dan tahun akademik bisa diubah, dan kelas bisa dinonaktifkan bila sudah selesai.',
      },
      {
        target: 'admin-detail-tabs',
        title: 'Tab Anggota',
        description: 'Pindah antara daftar anggota dan tab untuk menambah mahasiswa atau dosen.',
      },
      {
        target: 'admin-detail-isi',
        title: 'Kelola Anggota Kelas',
        description: 'Lihat anggota kelas, keluarkan bila perlu, atau pilih akun baru untuk dimasukkan.',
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
        description: 'Bagian atas halaman merangkum sesi ini: skenario dan status evaluasinya, klien, percobaan dan sesi, serta tombol aksi. Langkah berikut membahas tiap bagian.',
      },
      {
        target: 'evaluasi-klien',
        title: 'Klien',
        description: 'Nama, usia, dan pekerjaan klien virtual, serta target perubahan yang menjadi tujuan percakapan.',
      },
      {
        target: 'evaluasi-sesi',
        title: 'Percobaan dan Sesi',
        description: 'Pilih percobaan dan sesi dengan klien yang sama untuk berpindah antar hasil. Di bawahnya ada waktu, durasi, dan jumlah giliran bicara.',
      },
      {
        target: 'evaluasi-filter',
        title: 'Filter Percobaan',
        description: 'Menyaring daftar percobaan menurut durasi dan status evaluasi. Muncul bila percobaannya sudah banyak.',
      },
      {
        target: 'evaluasi-hapus',
        title: 'Hapus Riwayat',
        description: 'Khusus latihan mandiri. Pilih menghapus sesi ini, seluruh percobaan, atau seluruh riwayat dengan klien ini.',
      },
      {
        target: 'evaluasi-latih',
        title: 'Latih Lagi',
        description: 'Membuka briefing untuk mengulang skenario ini sebagai percobaan baru. Hasil percobaan sebelumnya tetap tersimpan.',
      },
      {
        target: 'evaluasi-unduh',
        title: 'Unduh PDF',
        description: 'Menyimpan hasil evaluasi sebagai PDF: versi 1 halaman (lembar MITI) atau lengkap dengan semua tab. Tombol ini muncul setelah evaluasi selesai.',
      },
      {
        target: 'evaluasi-penilaian',
        title: 'Beri Nilai Sesi',
        description: 'Isi nilai 0 sampai 100 (wajib) dan catatan (opsional), lalu simpan. Mahasiswa bisa melihat keduanya.',
      },
      {
        target: 'evaluasi-nilai-dosen',
        title: 'Nilai dan Catatan Dosen',
        description: 'Nilai dan catatan dari dosen. Kosong sampai dosen menilai. Bila ada beberapa dosen, tampil rata-rata beserta nilai tiap dosen.',
      },
      {
        target: 'evaluasi-tabs',
        title: 'Tab Hasil Evaluasi',
        description: 'Pindah tab untuk melihat ringkasan skor, kode MITI, proses MI, suara dan wajah, serta transkrip.',
      },
      {
        target: 'evaluasi-konten',
        title: 'Hasil Evaluasi',
        description: 'Isi tab yang dipilih. Tiap penilaian disertai nomor giliran sebagai bukti; klik nomornya untuk langsung ke transkrip.',
      },
    ],
  },
  {
    match: (path) => path === '/panduan-miti',
    label: 'Panduan MITI',
    steps: [
      {
        target: 'miti-tabs',
        title: 'Pilih Bagian Panduan',
        description: 'Pilih tab sesuai yang ingin dipelajari: Ringkasan, Kode Perilaku, Skor & Ukuran, atau Proses MI.',
      },
      {
        target: 'miti-content',
        title: 'Aturan dan Rumus',
        description: 'Arti tiap kode perilaku, rumus %CR dan R:Q, dan batas durasi sesi, untuk membantu membaca evaluasi.',
      },
    ],
  },
  {
    match: (path) => path === '/bantuan',
    label: 'Pusat Bantuan',
    steps: [
      {
        target: 'bantuan-topik',
        title: 'Pertanyaan per Topik',
        description: 'Klik pertanyaan untuk membuka jawabannya.',
      },
      {
        target: 'bantuan-kontak',
        title: 'Lapor Kendala',
        description: 'Kirim email ke admin dengan format laporan yang sudah disiapkan.',
      },
    ],
  },
  {
    match: (path) => path === '/profil',
    label: 'Profil',
    steps: [
      {
        target: 'profil-data',
        title: 'Data Akun',
        description: 'Foto, nama, email, peran, status, dan identitas akun. Perubahan data dilakukan admin.',
      },
      {
        target: 'profil-tampilan',
        title: 'Tampilan',
        description: 'Klik Ubah untuk memilih tema terang atau gelap dan mengatur ukuran teks.',
      },
      {
        target: 'profil-keamanan',
        title: 'Keamanan',
        description: 'Klik Ubah untuk mengganti kata sandi.',
      },
      {
        target: 'profil-kelas',
        title: 'Kelas Terhubung',
        description: 'Kelas yang diikuti akun ini.',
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
