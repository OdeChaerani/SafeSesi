// Definisi isian form skenario, petunjuk pengisiannya (BRD Lampiran 1 dan 2), dan pengecekannya.
// Aturan sebenarnya ada di backend. `public: true` = ikut ditampilkan ke mahasiswa sebelum sesi.

const LEVELS = [['guarded', 'Terbatas'], ['medium', 'Sedang'], ['high', 'Tinggi']]
const LEVEL_HELP = {
  guarded: 'Membahas hal umum atau faktual tanpa rincian pribadi.',
  medium: 'Menyampaikan hal pribadi yang spesifik terkait masalahnya, belum yang paling sensitif.',
  high: 'Mengungkapkan materi sensitif dan bermakna secara emosional.',
}
// shortcut: daftar tetap mengikuti isi public/avatar (girl2.glb sama persis dengan girl1.glb, jadi tidak ditawarkan);
// belum ada avatar laki-laki. Avatar baru perlu potret PNG di public/avatar/thumbs/.
const AVATARS = [['girl1.glb', 'Avatar 1'], ['girl3.glb', 'Avatar 2'], ['woman1.glb', 'Avatar 3'], ['girl_default.glb', 'Avatar 4']]

const text = (name, label, extra = {}) => ({ name, label, type: 'text', maxLength: 150, ...extra })
const area = (name, label, extra = {}) => ({ name, label, type: 'textarea', maxLength: 4000, ...extra })
// Isian berupa beberapa poin; disimpan sebagai satu teks, satu poin per baris.
const points = (name, label, extra = {}) => ({ ...area(name, label, extra), type: 'points' })
const select = (name, label, options, extra = {}) => ({ name, label, type: 'select', options, ...extra })

/** Isian persona.avatar_file; dipilih di bagian Identitas dasar. */
export const AVATAR_FIELD = { name: 'avatar_file', label: 'Avatar', type: 'avatar', options: AVATARS, required: true, public: true, help: 'Tampilan klien di ruang simulasi dan foto profilnya.' }

/** Langkah form. Di tiap bagian, part kosong = isian di tingkat teratas. */
export const STEPS = [
  {
    id: 'persona', label: 'Persona', icon: 'face',
    intro: 'Persona adalah gambaran siapa klien dan bagaimana ia biasanya bersikap.',
    points: [
      'Dipakai untuk membentuk karakter dan tampilan avatar klien.',
      'Isian di langkah ini tidak dicatat sebagai topik pembahasan. Hal penting yang harus digali mahasiswa tulis di Riwayat dan dampak masalah (langkah Kasus) atau di langkah Info tersembunyi.',
      'Sebelum sesi, mahasiswa hanya melihat nama, usia, jenis kelamin, dan pekerjaan atau pendidikan klien.',
    ],
    sections: [
      {
        part: 'persona', title: 'Identitas dasar', icon: 'badge', columns: 3,
        fields: [
          text('name', 'Nama klien', { required: true, public: true, help: 'Gunakan nama fiktif.', placeholder: 'Contoh: Bu Rahma' }),
          { name: 'age', label: 'Usia (tahun)', type: 'number', min: 10, max: 120, required: true, public: true, help: 'Sesuaikan dengan pendidikan, pekerjaan, dan pengalaman klien.', placeholder: 'Contoh: 34' },
          select('gender', 'Jenis kelamin', [['', 'Pilih'], ['Perempuan', 'Perempuan'], ['Laki-laki', 'Laki-laki']], { required: true, public: true, help: 'Menentukan suara klien, bukan kepribadiannya.' }),
          text('education', 'Pendidikan', { maxLength: 4000, public: true, help: 'Jenjang dan status studi. Nama institusi tidak wajib.', placeholder: 'Contoh: Semester 3' }),
          select('marital_status', 'Status pernikahan', [['', 'Pilih'], ...['Belum kawin', 'Kawin', 'Cerai hidup', 'Cerai mati'].map((v) => [v, v])], { help: 'Isi bila relevan dengan latar atau masalah klien.' }),
          text('occupation', 'Pekerjaan', { maxLength: 4000, public: true, help: 'Contohnya mahasiswa penuh waktu atau pekerja yang sedang kuliah.', placeholder: 'Contoh: Karyawan' }),
        ],
      },
      {
        part: 'persona', title: 'Kepribadian dan gaya bicara', icon: 'psychology',
        fields: [
          points('personality', 'Karakteristik pribadi', {
            required: true,
            help: 'Tulis perilaku konkret, bukan label.',
            placeholder: 'Contoh: sulit menolak teman',
            example: 'Bertanggung jawab dan cenderung memendam. Sulit menolak permintaan teman meski sudah kewalahan. Butuh waktu untuk percaya pada orang baru.',
          }),
          points('communication_style', 'Gaya komunikasi', {
            required: true,
            help: 'Cara klien biasanya berbicara dan mengungkapkan perasaan.',
            placeholder: 'Contoh: menjawab singkat',
            example: 'Menjawab singkat pada awal pertemuan, mulai bercerita panjang setelah merasa didengar, ragu menyebut perasaan pribadi.',
          }),
          area('family_background', 'Latar belakang keluarga', {
            help: 'Satu uraian; komposisi keluarga, hubungan dengan orang tua, dan kondisi ekonomi hanya panduan isi. Bila ini akar masalah yang harus digali mahasiswa, tulis juga di Riwayat dan dampak masalah atau Info tersembunyi.',
            placeholder: 'Contoh: anak kedua dari tiga bersaudara, dekat dengan ibu, ekonomi keluarga cukup.',
          }),
          points('additional_background', 'Latar tambahan yang relevan', {
            wide: true,
            help: 'Pengalaman hidup serta hubungan atau dukungan sosial yang membantu memahami klien. Peristiwa yang langsung berkaitan dengan masalah saat ini ditulis di Kasus.',
            placeholder: 'Contoh: punya sahabat dekat',
          }),
        ],
      },
    ],
  },
  {
    id: 'kasus', label: 'Kasus', icon: 'description',
    intro: 'Kasus adalah masalah yang dibawa klien dan hal-hal yang bisa digali mahasiswa selama percakapan.',
    points: [
      'Sebelum sesi, mahasiswa hanya melihat judul, target perubahan, dan ringkasan informasi awal.',
      'Isian lainnya di langkah ini tidak ditampilkan ke mahasiswa.',
    ],
    sections: [
      {
        part: '', title: 'Latihan', icon: 'flag',
        fields: [
          text('title', 'Judul skenario', { required: true, wide: true, public: true, help: 'Nama latihan ini.', placeholder: 'Contoh: Membagi waktu kerja dan kuliah' }),
          area('change_target', 'Target perubahan', { required: true, public: true, help: 'Perilaku yang dapat dieksplorasi dalam percakapan.', placeholder: 'Contoh: mengatur jadwal agar waktu kerja, kuliah, dan istirahat lebih seimbang.' }),
        ],
      },
      {
        part: 'case', title: 'Isi kasus', icon: 'clinical_notes',
        fields: [
          area('initial_summary', 'Ringkasan informasi awal', {
            required: true, public: true, counter: true,
            help: '2-3 kalimat netral: identitas dasar, latar pertemuan, dan alasan datang secara umum. Tanpa informasi tersembunyi, diagnosis, atau arah solusi.',
            placeholder: 'Contoh: Bu Rahma, 34 tahun, datang ke layanan konseling kampus.',
            example: 'Bu Rahma, 34 tahun, karyawan yang sedang melanjutkan kuliah. Ia datang ke layanan konseling kampus atas saran dosen walinya. Ia ingin bercerita tentang kesibukannya belakangan ini.',
          }),
          area('main_problem', 'Permasalahan utama', {
            required: true,
            help: 'Jelaskan dari sudut pandang klien, tanpa langsung menetapkan diagnosis.',
            placeholder: 'Contoh: merasa waktunya habis dan sulit menyelesaikan tugas.',
            example: 'Saya merasa waktu saya habis. Pekerjaan dan kuliah sama-sama menuntut, tugas sering selesai mepet, dan saya mudah lelah.',
          }),
          area('history_impact', 'Riwayat dan dampak masalah', {
            help: 'Satu uraian; kapan mulai muncul, peristiwa terkait, dan dampaknya pada kehidupan klien hanya panduan isi.',
            placeholder: 'Contoh: mulai terasa sejak awal semester ini.',
            example: 'Mulai terasa sejak awal semester ini, ketika jam kerja bertambah bersamaan dengan jadwal kuliah. Sejak itu tidur berkurang dan akhir pekan dipakai mengejar tugas.',
          }),
          area('expectation_change_context', 'Harapan klien dan konteks perubahan', {
            required: true,
            help: 'Bedakan harapan awal klien dengan fokus perubahan yang nantinya diperjelas bersama konselor. Konteks perubahan bukan tujuan yang sudah disepakati.',
            placeholder: 'Contoh: berharap tidak terlalu lelah; konteksnya pembagian waktu kerja dan kuliah.',
          }),
          area('health_condition', 'Kondisi kesehatan yang relevan', {
            help: 'Cantumkan bila perlu. Keluhan seperti kelelahan tidak otomatis dinyatakan sebagai diagnosis.',
            placeholder: 'Contoh: sering merasa lelah di sore hari.',
          }),
        ],
      },
    ],
  },
  {
    id: 'tersembunyi', label: 'Info tersembunyi', icon: 'visibility_off',
    intro: 'Informasi tersembunyi adalah hal pribadi klien (fakta, pengalaman, perasaan, atau alasan) yang belum diketahui mahasiswa dan baru diceritakan bila mahasiswa berhasil menggalinya.',
    points: [
      'Isi minimal 3 informasi. Semakin banyak (maksimal 10), semakin banyak yang bisa digali dan semakin baik latihannya.',
      'Tiap informasi punya judul singkat dan tingkat keterbukaan minimal: Terbatas, Sedang, atau Tinggi.',
      'Klien baru menceritakannya setelah tingkat keterbukaannya mencapai tingkat itu atau lebih tinggi.',
      'Tidak ditampilkan ke mahasiswa sebelum sesi.',
    ],
    sections: [],
  },
  {
    id: 'kondisi', label: 'Kondisi awal', icon: 'mood',
    intro: 'Keadaan klien di awal sesi: perasaannya, seberapa terbuka ia, dan ke arah mana ia condong soal perubahan.',
    points: [
      'Ini hanya titik awal. Selama percakapan, kondisi klien ikut berubah sesuai cara mahasiswa menanggapinya, misalnya jadi lebih terbuka bila merasa dipahami.',
      'Tidak ditampilkan ke mahasiswa.',
    ],
    sections: [
      {
        part: 'initial_state', title: 'Emosi dan keterbukaan', icon: 'mood',
        fields: [
          text('emotion_type', 'Emosi awal', { required: true, help: 'Jenis emosi klien saat sesi dimulai.', placeholder: 'Contoh: cemas' }),
          select('disclosure_level', 'Tingkat keterbukaan awal', LEVELS, {
            required: true,
            help: 'Seberapa terbuka klien saat sesi dimulai.',
            optionHelp: LEVEL_HELP,
          }),
          area('emotion_cause', 'Penyebab emosi', { help: 'Penyebab atau konteks emosi tersebut.', placeholder: 'Contoh: cemas karena takut mengecewakan teman.' }),
          area('disclosure_trigger', 'Keterangan keterbukaan awal', { help: 'Perilaku keterbukaan di awal sesi, dan apa yang membuat klien lebih terbuka (misalnya merasa dipahami, dihargai pilihannya) atau kembali menjawab singkat.', placeholder: 'Contoh: awalnya hanya bercerita soal jadwal yang padat.' }),
        ],
      },
      {
        part: 'initial_state', title: 'Ambivalensi dan hubungan', icon: 'balance',
        fields: [
          select('ambivalence_lean', 'Kecenderungan ambivalensi', [['both', 'Seimbang'], ['toward_change', 'Cenderung berubah'], ['toward_status_quo', 'Cenderung bertahan']], { required: true, wide: true, help: 'Arah yang lebih kuat antara alasan berubah dan alasan bertahan.' }),
          points('reasons_to_change', 'Alasan ingin berubah', { help: 'Alasan klien untuk berubah.', placeholder: 'Contoh: ingin lebih santai.' }),
          points('reasons_to_maintain', 'Alasan mempertahankan keadaan', { help: 'Alasan klien mempertahankan keadaan saat ini.', placeholder: 'Contoh: takut dianggap lalai' }),
          { name: 'discord_present', label: 'Sesi dimulai dengan ketegangan hubungan (discord)', type: 'checkbox', help: 'Centang bila ketegangan sudah tampak pada awal sesi. Ketidaksetujuan atau alasan mempertahankan keadaan tidak otomatis berarti discord.' },
          area('discord_context', 'Konteks ketegangan', { requiredIf: 'discord_present', help: 'Apa yang memicu ketegangan.', placeholder: 'Contoh: merasa dipaksa berubah' }),
          area('discord_response', 'Bentuk respons ketegangan', { requiredIf: 'discord_present', help: 'Cara klien menunjukkan ketegangan itu.', placeholder: 'Contoh: menyatakan merasa tidak didengar' }),
        ],
      },
    ],
  },
  {
    id: 'tinjau', label: 'Tinjau dan simpan', icon: 'task_alt',
    intro: 'Baca ulang seluruh isian sebelum menyimpan. Mahasiswa hanya melihat isi panel Pratinjau.',
    sections: [],
  },
]

export const FACT_FIELDS = [
  text('short_title', 'Judul singkat', { required: true, help: 'Menjadi nama topik di catatan pembahasan.', placeholder: 'Contoh: Khawatir soal atasan' }),
  area('fact', 'Isi informasi', { required: true, help: 'Fakta, pengalaman, perasaan, atau alasan pribadi klien.', placeholder: 'Contoh: ia takut dinilai tidak mampu bila meminta jam kerjanya dikurangi.' }),
  select('min_disclosure_level', 'Tingkat keterbukaan minimal', LEVELS, { required: true, help: 'Fakta baru boleh diungkap pada tingkat ini atau lebih tinggi.', optionHelp: LEVEL_HELP }),
]
export const MIN_FACTS = 3
export const MAX_FACTS = 10

const FACT_STEP = STEPS.findIndex((s) => s.id === 'tersembunyi')

export const emptyFact = () => ({ short_title: '', fact: '', min_disclosure_level: 'medium' })

export const emptyScenario = () => ({
  title: '', change_target: '', persona: {}, case: {},
  initial_state: { disclosure_level: 'guarded', ambivalence_lean: 'both', discord_present: false },
  hidden_facts: Array.from({ length: MIN_FACTS }, emptyFact),
})

export const countSentences = (value) => String(value ?? '').split(/[.!?]+(?:\s|$)/).filter((part) => part.trim()).length

const empty = (value) => !String(value ?? '').trim()

/** Salinan siap simpan: kotak poin yang kosong dibuang. */
export function cleanContent(content) {
  const result = { ...content }
  for (const { part, fields } of STEPS.flatMap((s) => s.sections)) {
    for (const { name, type } of fields) {
      if (type !== 'points' || !result[part][name]) continue
      result[part] = { ...result[part], [name]: result[part][name].split('\n').map((p) => p.trim()).filter(Boolean).join('\n') }
    }
  }
  return result
}
const missing = (field, where = '') => `${field.label}${where} belum ${field.type === 'select' ? 'dipilih' : 'diisi'}.`

/** Isian ber-`requiredIf` hanya tampil, dan wajib, bila pemicunya dicentang. */
export const visibleFields = (fields, values) =>
  fields.filter((f) => !f.requiredIf || values[f.requiredIf]).map(({ requiredIf, ...f }) => (requiredIf ? { ...f, required: true } : f))

/** Isian wajib pada satu langkah beserta pesan masalahnya (null = sudah benar). */
export function requiredChecks(content, index) {
  const checks = STEPS[index].sections.flatMap(({ part, fields }) =>
    visibleFields(fields, part ? content[part] : content).filter((f) => f.required).map((f) => {
      const value = (part ? content[part] : content)[f.name]
      let problem = null
      if (empty(value)) problem = missing(f)
      else if (f.type === 'number' && !(Number(value) >= f.min && Number(value) <= f.max)) problem = `${f.label} harus antara ${f.min} dan ${f.max}.`
      return { label: f.label, problem }
    }),
  )
  // Avatar tidak ada di daftar isian bagian; belum ada avatar laki-laki, jadi hanya wajib untuk klien perempuan.
  if (STEPS[index].id === 'persona' && content.persona.gender === 'Perempuan') {
    checks.push({ label: 'Avatar', problem: empty(content.persona.avatar_file) ? 'Avatar belum dipilih.' : null })
  }
  if (index !== FACT_STEP) return checks
  const tooFew = { label: 'Jumlah informasi', problem: content.hidden_facts.length < MIN_FACTS ? `Isi minimal ${MIN_FACTS} informasi tersembunyi.` : null }
  return [tooFew, ...content.hidden_facts.flatMap((fact, i) =>
    FACT_FIELDS.filter((f) => f.required).map((f) => ({
      label: `${f.label} ${i + 1}`,
      problem: empty(fact[f.name]) ? missing(f, ` pada informasi ${i + 1}`) : null,
    })),
  )]
}

/** Masalah pertama pada satu langkah, atau null. */
export const stepProblem = (content, index) => requiredChecks(content, index).find((c) => c.problem)?.problem ?? null

/** Langkah bermasalah paling awal: { step, message }, atau null bila semua lengkap. */
export function firstProblem(content) {
  for (let step = 0; step < STEPS.length; step += 1) {
    const message = stepProblem(content, step)
    if (message) return { step, message }
  }
  return null
}
