import { useState } from 'react'
import Collapse from '../../components/ui/Collapse'
import CopyButton from '../../components/ui/CopyButton'
import HeroBand from '../../components/ui/HeroBand'
import PageHeader from '../../components/ui/PageHeader'
import Panel from '../../components/ui/Panel'
import { useToasts } from '../../hooks/useToasts'
import { gmailComposeUrl, isEmail } from '../../utils/gmail'

const SUPPORT_EMAIL = (import.meta.env.VITE_ADMIN_CONTACT || '').trim()
const ROLE_LABELS = { student: 'Mahasiswa', lecturer: 'Dosen', admin: 'Admin' }

const reportBody = (user) => `Halo Admin SafeSesi,

Saya ingin melaporkan kendala berikut.

Nama lengkap: ${user?.name || ''}
NPM / NIP:
Email akun: ${user?.email || ''}
Peran: ${ROLE_LABELS[user?.role] || ''}
Jenis kendala (${HELP[user?.role]?.issues}):
Deskripsi singkat (halaman apa, kapan, apa yang terjadi):

Tangkapan layar (lampirkan bila ada):

Terima kasih.`

const FORGOT_PASSWORD = ['Saya lupa kata sandi, bagaimana mengatur ulangnya?', 'Di halaman masuk, klik "Lupa kata sandi?" lalu isi email akun. Tautan atur ulang dikirim ke email tersebut (cek juga folder spam). Bila tidak kunjung masuk, hubungi admin.']

const DISPLAY_HELP = ['Bagaimana mengubah ukuran teks atau tema?', 'Klik ikon Tt di bilah atas untuk ukuran teks (tombol − dan +, atau ketik angka 12 sampai 24), dan matahari atau bulan untuk tema terang atau gelap. Semua pengaturan juga ada di Profil, bagian Tampilan.']
const accountGroup = (...items) => ({ title: 'Akun & Akses Masuk', icon: 'key', tone: 'bg-brand-soft', items })

const HELP = {
  student: {
    intro: 'Jawaban seputar akun, kelas, sesi latihan, mikrofon, dan evaluasi.',
    issues: 'akun / kelas / mikrofon atau suara / avatar / evaluasi / lainnya',
    groups: [
      accountGroup(FORGOT_PASSWORD, DISPLAY_HELP),
      {
        title: 'Latihan & Kelas',
        icon: 'school',
        tone: 'bg-pink-soft',
        items: [
          ['Apa beda Latihan Mandiri dan latihan kelas?', 'Latihan Mandiri dipilih sendiri dari katalog, hasilnya bersifat privat dan bukan nilai akhir. Latihan kelas ditetapkan dosen, punya tenggat, dan bisa diberi nilai serta catatan.'],
          ['Kelas saya tidak muncul, kenapa?', 'Anggota kelas diatur oleh admin. Hubungi admin lewat email bantuan di bawah. Akun tanpa NPM (luar institusi) hanya memakai jalur mandiri.'],
          ['Bisakah percakapan dilanjutkan?', 'Bisa. Di halaman briefing, pilih lanjutkan. Catatan topik sesi sebelumnya ditampilkan supaya percakapan bisa disambung.'],
        ],
      },
      {
        title: 'Mikrofon, Suara & Avatar',
        icon: 'mic',
        tone: 'bg-emerald-100',
        items: [
          ['Mikrofon tidak terdeteksi atau suara saya tidak masuk?', 'Izinkan mikrofon lewat ikon gembok di bilah alamat browser, pastikan perangkat mikrofon yang benar terpilih dan tidak sedang dipakai aplikasi lain, lalu muat ulang halaman.'],
          ['Suara klien virtual tidak terdengar atau balasannya lambat?', 'Periksa volume dan perangkat keluaran suara. Balasan bergantung pada koneksi internet, jadi gunakan jaringan yang stabil.'],
          ['Avatar lama dimuat atau patah-patah?', 'Pemuatan pertama butuh waktu karena model 3D diunduh. Tutup tab atau aplikasi berat lain, lalu muat ulang halaman.'],
          ['Apakah kamera wajib dan untuk apa?', 'Wajib untuk latihan kelas, tidak wajib untuk latihan mandiri. Kamera hanya membaca ekspresi wajah untuk bahan evaluasi. Pratinjaunya bisa dibuka dari ruang simulasi.'],
        ],
      },
      {
        title: 'Sesi & Evaluasi',
        icon: 'bar_chart',
        tone: 'bg-cream',
        items: [
          ['Apakah durasi sesi memengaruhi evaluasi?', 'Ya. Sampai 5 menit, evaluasi hanya memuat kode perilaku dan ukuran dari jumlah kode. Di atas 5 menit evaluasi lengkap; skor global lebih mudah ditetapkan bila sesi 10 menit atau lebih.'],
          ['Di mana melihat nilai dan catatan dosen?', 'Buka sesinya dari Riwayat. Nilai dan catatan tampil di halaman evaluasi setelah dosen menilai.'],
          ['Bagaimana menghapus riwayat latihan?', 'Buka Detail sesinya dari Riwayat, lalu klik Hapus di kotak Sesi. Pilih sesi ini saja, seluruh percobaan, atau seluruh riwayat dengan klien itu. Hanya latihan mandiri yang bisa dihapus, sesi hanya bisa dihapus sendiri bila itu sesi terakhir di percobaannya, dan sesi yang belum selesai harus diakhiri dulu.'],
          ['Apakah hasil evaluasi bisa diunduh?', 'Bisa. Buka halaman evaluasi sesi, lalu klik "Unduh PDF" dan pilih versi 1 halaman atau lengkap.'],
          ['Koneksi internet terputus di tengah sesi?', 'Sambungkan lagi internetnya, lalu kirim ulang giliran yang gagal. Giliran yang sudah berbalas tetap tersimpan, dan sesi yang belum diakhiri bisa dilanjutkan.'],
        ],
      },
    ],
  },
  lecturer: {
    intro: 'Jawaban seputar akun, kelas, skenario, dan peninjauan sesi mahasiswa.',
    issues: 'akun / kelas / latihan atau tenggat / skenario / evaluasi / lainnya',
    groups: [
      accountGroup(FORGOT_PASSWORD, DISPLAY_HELP),
      {
        title: 'Kelas & Latihan',
        icon: 'school',
        tone: 'bg-pink-soft',
        items: [
          ['Kelas yang saya ampu tidak muncul, atau mahasiswanya belum lengkap?', 'Dosen dan mahasiswa dimasukkan ke kelas oleh admin. Hubungi admin lewat email bantuan di bawah.'],
          ['Bagaimana menugaskan latihan dan mengatur tenggat?', 'Buka Kelas, pilih kelasnya, lalu tambah latihan. Menu titik tiga pada kartu latihan, pilih "Atur latihan", mengubah tenggat dan jumlah sesi per percobaan.'],
          ['Bisakah satu mahasiswa diberi tenggat atau percobaan tambahan?', 'Bisa. Buka "Lihat progres" pada latihan, pilih mahasiswanya, lalu gunakan tombol "Atur khusus".'],
          ['Bagaimana melihat dan mengunduh nilai mahasiswa?', 'Buka Kelas, pilih kelasnya, lalu tab Mahasiswa untuk melihat nilai tiap latihan dan rata-ratanya. Klik "Detail" untuk nilai satu mahasiswa. "Unduh rekap" menyediakan Excel, CSV, atau PDF; halaman Lihat progres punya tombol yang sama untuk satu latihan.'],
        ],
      },
      {
        title: 'Skenario',
        icon: 'description',
        tone: 'bg-emerald-100',
        items: [
          ['Bagaimana membuat skenario sendiri?', 'Buka menu Skenario, klik "Buat skenario", lalu isi lima tab: Persona, Kasus, Info tersembunyi, Kondisi awal, dan Tinjau dan simpan.'],
          ['Apa yang dilihat mahasiswa dari skenario saya?', 'Hanya isi briefing seperti pada panel Pratinjau. Info tersembunyi tidak ikut tampil.'],
        ],
      },
      {
        title: 'Peninjauan & Evaluasi',
        icon: 'rate_review',
        tone: 'bg-cream',
        items: [
          ['Bagaimana menilai sesi mahasiswa?', 'Buka sesi dari Beranda (Sesi Belum Ditinjau) atau dari daftar mahasiswa pada latihan. Isi nilai 0 sampai 100 (wajib) dan catatan (opsional), lalu simpan. Mahasiswa bisa melihat keduanya.'],
          ['Mengapa skor global sebuah sesi tidak ada?', 'Sesi 5 menit atau kurang hanya dinilai kode perilakunya. Di bawah 10 menit, skor global perlu dibaca hati-hati.'],
          ['Apakah hasil evaluasi bisa diunduh?', 'Bisa. Buka halaman evaluasi sesi, lalu klik "Unduh PDF" dan pilih versi 1 halaman atau lengkap.'],
        ],
      },
    ],
  },
  admin: {
    intro: 'Jawaban seputar pengelolaan akun pengguna dan kelas.',
    groups: [
      {
        title: 'Akun Pengguna',
        icon: 'group',
        tone: 'bg-brand-soft',
        items: [
          DISPLAY_HELP,
          ['Bagaimana menambah akun baru?', 'Di menu Pengguna, klik Tambah. Akun dibuat beserta satu tautan aktivasi untuk pengguna.'],
          ['Bagaimana menangani pengguna yang lupa kata sandi?', 'Permintaannya muncul di bagian atas halaman Pengguna. Klik "Terbitkan tautan" lalu sampaikan tautannya ke pengguna, atau Tolak bila tidak perlu.'],
          ['Pengguna belum menerima atau kehilangan tautan aktivasi?', 'Buka menu di ujung baris akun, lalu kirim ulang aktivasi. Tautan hanya tampil sekali, jadi salin saat muncul.'],
        ],
      },
      {
        title: 'Kelas',
        icon: 'school',
        tone: 'bg-pink-soft',
        items: [
          ['Bagaimana memasukkan atau mengeluarkan anggota kelas?', 'Buka menu Kelas, pilih kelasnya, lalu gunakan tab anggota untuk menambah atau mengeluarkan dosen dan mahasiswa.'],
          ['Bagaimana bila kelas sudah selesai?', 'Buka detail kelas lalu nonaktifkan kelasnya.'],
        ],
      },
    ],
  },
}

function FaqItem({ id, question, answer }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="border-t border-slate-100 first:border-t-0">
      <button
        type="button"
        onClick={() => setOpen((prev) => !prev)}
        aria-expanded={open}
        aria-controls={id}
        className="w-full flex items-center justify-between gap-3 py-3 text-left text-sm text-slate-600 hover:text-brand cursor-pointer rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-brand"
      >
        {question}
        <span className={`material-symbols-outlined !text-[20px] shrink-0 text-brand transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden="true">expand_more</span>
      </button>
      <Collapse open={open} id={id}>
        <p className="pb-3 text-xs text-slate-600 leading-relaxed">{answer}</p>
      </Collapse>
    </div>
  )
}

export default function HelpPage({ user }) {
  const { addToast } = useToasts()
  const { intro, groups } = HELP[user?.role] || HELP.student

  return (
    <div className="flex flex-col gap-4 w-full">
      <PageHeader title="Pusat Bantuan">
        {intro}
      </PageHeader>

      <div data-tour="bantuan-topik" className="flex flex-col gap-4">
      {groups.map((group, g) => (
        <Panel as="section" round="2xl" key={group.title} className="overflow-hidden">
          <div className={`${group.tone} px-5 py-4 flex items-center gap-3`}>
            <span className="w-10 h-10 shrink-0 rounded-full bg-white text-brand flex items-center justify-center">
              <span className="material-symbols-outlined !text-[20px]" aria-hidden="true">{group.icon}</span>
            </span>
            <h2 className="text-sm md:text-base font-bold font-display text-ink">{group.title}</h2>
          </div>
          <div className="px-5">
            {group.items.map(([question, answer], i) => (
              <FaqItem key={question} id={`faq-${g}-${i}`} question={question} answer={answer} />
            ))}
          </div>
        </Panel>
      ))}
      </div>

      {/* Kontaknya admin sendiri, jadi tidak ditampilkan untuk admin. */}
      {user?.role !== 'admin' && <div data-tour="bantuan-kontak"><Panel as="section" round="2xl" className="overflow-hidden">
        <HeroBand
          media={
            <span className="w-16 h-16 shrink-0 rounded-full bg-white text-brand flex items-center justify-center">
              <span className="material-symbols-outlined !text-[32px]" aria-hidden="true">support_agent</span>
            </span>
          }
          action={isEmail(SUPPORT_EMAIL) && (
            // <a> biasa: Button `to` memakai router, tidak bisa membuka tautan luar.
            <a
              href={gmailComposeUrl(SUPPORT_EMAIL, 'Laporan kendala SafeSesi', reportBody(user))}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-full bg-accent hover:bg-accent-hover text-ink text-xs md:text-sm font-bold px-5 py-2.5 shadow-xs active:scale-95 transition outline-none focus-visible:ring-2 focus-visible:ring-brand focus-visible:ring-offset-2"
            >
              <span className="material-symbols-outlined !text-[16px]" aria-hidden="true">mail</span>
              Kirim email bantuan
              <span className="sr-only">(Gmail, tab baru)</span>
            </a>
          )}
        >
          <h2 className="text-base font-bold font-display text-ink">Masih mengalami kendala?</h2>
          <p className="text-xs text-slate-700">Kirim laporan ke admin sesuai format yang telah disiapkan.</p>
          {SUPPORT_EMAIL ? (
            <div className="flex items-center gap-1">
              <span className="text-xs font-semibold text-ink break-all">{SUPPORT_EMAIL}</span>
              <CopyButton value={SUPPORT_EMAIL} label="alamat email" onError={(message) => addToast('error', message)} />
            </div>
          ) : (
            <p className="text-xs text-slate-700">Alamat email bantuan belum diatur. Hubungi admin kampus.</p>
          )}
        </HeroBand>
      </Panel></div>}
    </div>
  )
}
