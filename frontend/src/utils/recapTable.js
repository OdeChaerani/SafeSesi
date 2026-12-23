// Menyusun tabel rekap nilai (untuk Excel, CSV, dan PDF) dari respons /lecturer/classes/{id}/recap.
// Hanya nilai: latihan yang belum dinilai dikosongkan, bukan 0.

const slug = (text) => text.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')

/**
 * detail = tampilkan juga nilai tiap dosen. scenarioId = hanya satu latihan (nomornya tetap menurut urutan di kelas).
 * Mengembalikan { header, rows, title, subtitle, filename } siap diekspor.
 */
export function buildRecapTable(recap, { detail = false, scenarioId = null } = {}) {
  const numbered = recap.scenarios.map((scenario, index) => ({ ...scenario, number: index + 1 }))
  const scenarios = scenarioId == null ? numbered : numbered.filter((s) => s.id === scenarioId)
  const names = new Map(recap.reviewers.map((r) => [r.id, r.name]))
  const single = scenarios.length === 1
  const label = (scenario, suffix) => (single ? suffix : `Latihan ${scenario.number}: ${scenario.title} - ${suffix}`)
  const cellOf = (student, scenario) => student.cells.find((c) => c.scenario_id === scenario.id)
  // Dosen yang menilai pada latihan itu saja, supaya tidak ada kolom yang kosong semua.
  const reviewersOf = (scenario) => [...new Set(recap.students.flatMap((s) => cellOf(s, scenario)?.scores.map((x) => x.reviewer_id) ?? []))]
    .sort((a, b) => (names.get(a) ?? '').localeCompare(names.get(b) ?? ''))

  const columns = scenarios.flatMap((scenario) => [
    ...(detail ? reviewersOf(scenario).map((id) => ({ header: label(scenario, names.get(id)), value: (student) => cellOf(student, scenario)?.scores.find((x) => x.reviewer_id === id)?.score })) : []),
    { header: label(scenario, detail ? 'Rata-rata' : 'Nilai'), value: (student) => cellOf(student, scenario)?.average },
  ])
  const graded = (student) => (single ? cellOf(student, scenarios[0])?.average : student.average)
  const header = ['No', 'Nama', 'NPM', ...columns.map((c) => c.header), ...(single ? [] : ['Rata-rata keseluruhan'])]
  const rows = recap.students.map((student, index) => [
    index + 1,
    student.name,
    student.npm ?? '',
    ...columns.map((c) => c.value(student) ?? ''),
    ...(single ? [] : [graded(student) ?? '']),
  ])
  const title = single ? `Rekap nilai: ${scenarios[0].title}` : 'Rekap nilai kelas'
  return {
    header,
    rows,
    title,
    subtitle: `${recap.class_name} (${recap.academic_year}) · ${new Date().toLocaleDateString('id-ID', { dateStyle: 'long' })}`,
    filename: `rekap-nilai-${slug(recap.class_name)}${single ? `-${slug(scenarios[0].title)}` : ''}-${new Date().toISOString().slice(0, 10)}`,
  }
}
