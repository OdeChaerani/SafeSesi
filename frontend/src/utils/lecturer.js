// Label, ringkasan, dan penyusunan baris untuk area dosen. Fungsi murni agar bisa diuji.

export const EVALUATION_LABELS = {
  none: { text: 'Belum dievaluasi', variant: 'warning' },
  running: { text: 'Evaluasi diproses', variant: 'warning' },
  completed: { text: 'Evaluasi selesai', variant: 'success' },
  failed: { text: 'Evaluasi gagal', variant: 'warning' },
}

export const PROGRESS_LABELS = {
  not_started: { text: 'Belum dimulai', className: 'bg-slate-100 text-slate-700' },
  in_progress: { text: 'Sedang berjalan', className: 'bg-amber-100 text-amber-900' },
  completed: { text: 'Selesai', className: 'bg-emerald-100 text-emerald-900' },
}

/** %CR dan R:Q hanya ada bila evaluasi selesai dan penyebutnya tidak nol. */
export const formatMeasure = (value, suffix = '') =>
  value === null || value === undefined ? '-' : `${Number(value).toLocaleString('id-ID', { maximumFractionDigits: 2 })}${suffix}`

/** "naik 3 dari 7 hari sebelumnya" */
export function weekDelta(current, previous) {
  const diff = current - previous
  if (diff === 0) return 'sama dengan 7 hari sebelumnya'
  return `${diff > 0 ? 'naik' : 'turun'} ${Math.abs(diff)} dari 7 hari sebelumnya`
}

const progressOf = (student, scenarioId) => student.progress.find((p) => p.scenario_id === scenarioId)?.status ?? 'not_started'

/** Jumlah mahasiswa kelas yang sudah menyelesaikan latihan ini. */
export const completedStudents = (students, scenarioId) => students.filter((s) => progressOf(s, scenarioId) === 'completed').length

/**
 * Baris daftar mahasiswa pada satu latihan: satu baris per sesi selesai (bisa lebih dari satu per mahasiswa),
 * dan satu baris berstatus saja untuk mahasiswa tanpa sesi selesai. Sesi milik mahasiswa yang sudah keluar
 * dari kelas tetap ditampilkan agar tidak hilang dari tinjauan.
 */
export function activityRows(students, scenarioId, sessions) {
  const rows = students.flatMap((s) => {
    const own = sessions.filter((session) => session.student_id === s.user_id)
    const base = { studentId: s.user_id, name: s.name, npm: s.npm }
    if (own.length === 0) return [{ ...base, key: `m${s.user_id}`, status: progressOf(s, scenarioId), session: null }]
    return own.map((session) => ({ ...base, key: `s${session.id}`, status: 'completed', session }))
  })
  const members = new Set(students.map((s) => s.user_id))
  const left = sessions
    .filter((session) => !members.has(session.student_id))
    .map((session) => ({
      key: `s${session.id}`, studentId: session.student_id, name: session.student_name, npm: session.student_npm,
      status: 'completed', session, leftClass: true,
    }))
  return [...rows, ...left]
}

/** filter: '' | status progres | 'pending' (perlu tinjauan) | 'incomplete' (evaluasi belum selesai). */
export function filterActivityRows(rows, search, filter) {
  const needle = search.trim().toLowerCase()
  return rows.filter((row) => {
    if (needle && !`${row.name} ${row.npm ?? ''}`.toLowerCase().includes(needle)) return false
    if (!filter) return true
    if (filter === 'pending') return Boolean(row.session) && !row.session.reviewed_by_me
    if (filter === 'incomplete') return Boolean(row.session) && row.session.evaluation_status !== 'completed'
    return row.status === filter
  })
}
