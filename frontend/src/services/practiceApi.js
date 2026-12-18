// Ruang latihan pengantar: klien berskrip, seluruhnya di peramban. Tidak memanggil backend, Gemini, atau suara,
// dan tidak menyimpan apa pun, jadi tidak masuk riwayat dan tidak mengurangi percobaan kelas.
// Identitas Nadia dan ringkasannya sama dengan ringkasan publik di briefing; ucapannya hanya berisi hal yang sudah tampil di sana
// (tidak ada fakta tersembunyi atau isi kasus), supaya ruang latihan konsisten dengan yang dilihat mahasiswa.

export const PRACTICE_SESSION_ID = 'contoh'

export const PRACTICE_ENDED_EVENT = 'onboarding:practice-ended'
export const PRACTICE_REPLIED_EVENT = 'onboarding:practice-replied'

const REPLIES = [
  'Hmm, belakangan aku merasa kewalahan. Kegiatanku banyak banget, kuliahku juga padat.',
]

// Raut klien tiap balasan, searah isi kalimatnya.
const EXPRESSIONS = ['sad']

// Suara klien: rekaman jawaban Nadia yang dibuat sekali lewat layanan suara sesi sungguhan (practiceAudio.js), lengkap dengan isyarat
// bibir dan waktu per huruf. Dimuat saat dibutuhkan dan tidak memanggil backend atau layanan suara saat dipakai.
async function practiceSpeech() {
  const { default: data } = await import('./practiceAudio.js')
  return { audio: Uint8Array.from(atob(data.audioBase64), (c) => c.charCodeAt(0)).buffer, visemes: data.visemes, charEndMs: data.charEndMs }
}

// Ucapan konselor untuk tiap rekaman di ruang latihan: teks sudah disiapkan, karena tidak ada pengenalan suara di sini.
const COUNSELOR_LINES = [
  'Halo, terima kasih sudah datang. Apa yang ingin kamu ceritakan hari ini?',
]

/** Kalimat yang diminta diucapkan pada langkah pengenalan; transkripsi giliran pertama selalu menghasilkan kalimat ini. */
export const PRACTICE_FIRST_LINE = COUNSELOR_LINES[0]

const practiceSession = {
  id: PRACTICE_SESSION_ID,
  status: 'in_progress',
  class_id: null,
  elapsed_ms: 0,
  idle_seconds: 0,
  idle_limit_minutes: 0, // 0 = tanpa batas diam
  turns: [],
  scenario: {
    id: 0,
    title: 'Latihan Pengantar',
    client_name: 'Nadia Maharani',
    client_age: 19,
    client_gender: 'Perempuan',
    client_avatar_file: null,
    client_role: 'Mahasiswi penuh waktu.',
    initial_summary: 'Nadia, 19 tahun, mahasiswi psikologi semester 3. Ia aktif di dua kepanitiaan dan satu organisasi, dan belakangan merasa kewalahan membagi waktu dengan kuliah. Ia datang untuk membicarakannya.',
    change_target: 'Membagi atau membatasi tanggung jawab tambahan agar sesuai dengan kemampuan dan waktu yang tersedia.',
  },
}

let state = { turns: [], ended: false }

const announce = (name) => window.dispatchEvent(new Event(name))

/** Memulai ulang percakapan contoh dari awal. Dipanggil saat ruang latihan dibuka. */
export function resetPractice() {
  state = { turns: [], ended: false }
}

export const practiceApi = {
  getSession: async () => ({
    ...practiceSession,
    status: state.ended ? 'completed' : 'in_progress',
    turns: state.turns,
  }),

  sendTurn: async (_sessionId, { content, start_ms: startMs = 0, end_ms: endMs = 0 }) => {
    const counselorNo = state.turns.length + 1
    const reply = REPLIES[Math.min(Math.floor(state.turns.length / 2), REPLIES.length - 1)]
    state.turns.push(
      { turn_no: counselorNo, speaker: 'counselor', content, start_ms: startMs, end_ms: endMs, input_mode: 'text' },
      { turn_no: counselorNo + 1, speaker: 'client', content: reply, start_ms: endMs, end_ms: endMs, input_mode: 'text' },
    )
    announce(PRACTICE_REPLIED_EVENT)
    const expression = EXPRESSIONS[Math.min(Math.floor(state.turns.length / 2) - 1, EXPRESSIONS.length - 1)]
    return { content: reply, turn_no: counselorNo + 1, expression, expression_segments: [], suggest_end: false } // tanpa saran mengakhiri: banner-nya menutupi tombol Transkrip yang sedang disorot
  },

  endSession: async () => {
    state.ended = true
    announce(PRACTICE_ENDED_EVENT)
  },

  transcribeAudio: async () => {
    const spoken = Math.floor(state.turns.length / 2)
    return { text: COUNSELOR_LINES[Math.min(spoken, COUNSELOR_LINES.length - 1)], words: [], duration_ms: 0 }
  },

  getClientAudio: practiceSpeech,
  flushFaceObservations: async () => {},
}
