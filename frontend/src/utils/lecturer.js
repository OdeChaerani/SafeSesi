// Label, ringkasan, dan penyusunan baris untuk area dosen. Fungsi murni agar bisa diuji.
import { numberSessions } from './sessionNumbers.js'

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

const mean = (values) => (values.length ? Math.round((values.reduce((sum, v) => sum + v, 0) / values.length) * 10) / 10 : null)

/**
 * Satu entri per mahasiswa pada satu latihan, berisi percobaannya (terbaru dulu) dan sesi tiap percobaan.
 * `sessions` = sesi selesai berpercakapan dari API (terbaru dulu). Percobaan lengkap bila jumlah sesinya sudah
 * mencapai `scenario.required_sessions`; percobaan yang belum lengkap tetap bisa dinilai.
 * myScore: nilai dosen ini pada salah satu sesi mahasiswa itu (satu dosen hanya menilai satu sesi per latihan).
 * average: rata-rata nilai semua dosen, dibobot jumlah penilai tiap sesi. Mahasiswa yang sudah keluar dari kelas
 * tetap ditampilkan agar sesinya tidak hilang dari tinjauan.
 */
export function activityStudents(students, scenario, sessions) {
  const build = (base, own, status) => {
    const numbered = numberSessions(own)
    const byAttempt = new Map()
    for (const item of [...numbered].reverse()) byAttempt.set(item.attempt, [...(byAttempt.get(item.attempt) ?? []), item])
    const attempts = [...byAttempt.entries()]
      .map(([attempt, list]) => ({
        attempt,
        sessions: list,
        complete: list.length >= scenario.required_sessions,
        graded: list.some((item) => item.my_score != null),
      }))
      .reverse()
    const mine = own.find((item) => item.my_score != null)
    const reviewers = own.reduce((sum, item) => sum + item.reviewer_count, 0)
    const weighted = own.reduce((sum, item) => sum + (item.score_average ?? 0) * item.reviewer_count, 0)
    return {
      ...base,
      key: `m${base.studentId}`,
      status: own.length ? 'completed' : status,
      attempts,
      sessionCount: own.length,
      myScore: mine?.my_score ?? null,
      gradedSessionId: mine?.id ?? null,
      reviewerCount: reviewers,
      average: reviewers ? Math.round((weighted / reviewers) * 10) / 10 : null,
      needsReview: own.length > 0 && !own.some((item) => item.reviewed_by_me),
      evaluationPending: own.some((item) => item.evaluation_status !== 'completed'),
    }
  }
  const members = new Set(students.map((s) => s.user_id))
  const current = students.map((s) =>
    build({ studentId: s.user_id, name: s.name, npm: s.npm, photo_v: s.photo_v }, sessions.filter((x) => x.student_id === s.user_id), progressOf(s, scenario.id)),
  )
  const leftIds = [...new Set(sessions.filter((x) => !members.has(x.student_id)).map((x) => x.student_id))]
  const left = leftIds.map((id) => {
    const own = sessions.filter((x) => x.student_id === id)
    return { ...build({ studentId: id, name: own[0].student_name, npm: own[0].student_npm }, own, 'completed'), leftClass: true, inactive: Boolean(own[0].student_inactive) }
  })
  return [...current, ...left]
}

/** Ringkasan nilai dosen ini pada satu latihan: berapa mahasiswa sudah dinilai dan rata-rata nilainya. */
export function gradingSummary(entries) {
  const withSessions = entries.filter((e) => e.sessionCount > 0)
  const scores = withSessions.filter((e) => e.myScore != null).map((e) => e.myScore)
  return { graded: scores.length, total: withSessions.length, average: mean(scores) }
}

/** filter: '' | status progres | 'pending' (perlu tinjauan) | 'incomplete' (evaluasi belum selesai). */
export function filterActivityStudents(entries, search, filter) {
  const needle = search.trim().toLowerCase()
  return entries.filter((entry) => {
    if (needle && !`${entry.name} ${entry.npm ?? ''}`.toLowerCase().includes(needle)) return false
    if (!filter) return true
    if (filter === 'pending') return entry.needsReview
    if (filter === 'incomplete') return entry.evaluationPending
    return entry.status === filter
  })
}

/**
 * Alasan seorang mahasiswa layak diberi pengaturan khusus, kosong bila tidak ada. Tombolnya hanya muncul bila
 * ada alasan (atau pengaturan khusus sudah ada, agar bisa diubah atau dicabut): tenggat yang berlaku untuknya
 * sudah lewat, atau seluruh percobaan yang diizinkan sudah terpakai.
 */
export function overrideReasons(entry, scenario, override, now = Date.now()) {
  if (entry.leftClass) return []
  const reasons = []
  const due = override?.due_at ?? scenario.due_at
  if (due && new Date(due).getTime() < now) reasons.push('Tenggat sudah lewat')
  const limit = override?.max_attempts ?? scenario.max_attempts
  if (entry.attempts.length >= limit) reasons.push(`Percobaan habis (${entry.attempts.length} dari ${limit})`)
  return reasons
}
