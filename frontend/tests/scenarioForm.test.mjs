import assert from 'node:assert/strict'
import test from 'node:test'
import { cleanContent, countSentences, emptyScenario, FACT_FIELDS, firstProblem, STEPS } from '../src/utils/scenarioForm.js'

const filled = () => {
  const content = emptyScenario()
  for (const { part, fields } of STEPS.flatMap((s) => s.sections)) {
    const target = part ? content[part] : content
    for (const f of fields) if (f.required) target[f.name] = target[f.name] || (f.type === 'number' ? 20 : 'x')
  }
  for (const f of FACT_FIELDS) content.hidden_facts[0][f.name] ||= 'x'
  return content
}

test('masalah pertama menunjuk langkahnya', () => {
  assert.equal(firstProblem(filled()), null)
  assert.equal(firstProblem(emptyScenario()).step, 0)

  const content = filled()
  content.persona.age = 5
  assert.match(firstProblem(content).message, /antara 10 dan 120/)
  assert.equal(firstProblem(emptyScenario()).message, 'Nama klien belum diisi.')
  content.persona.age = 20
  content.case.initial_summary = '   '
  assert.deepEqual([firstProblem(content).step, /Ringkasan/.test(firstProblem(content).message)], [1, true])
  content.case.initial_summary = 'x'
  content.hidden_facts.push({ short_title: '', fact: 'f', min_disclosure_level: 'high' })
  assert.deepEqual([firstProblem(content).step, /informasi 2/.test(firstProblem(content).message)], [2, true])
})

test('avatar wajib untuk klien perempuan', () => {
  const content = filled()
  content.persona.gender = 'Perempuan'
  assert.match(firstProblem(content).message, /Avatar belum dipilih/)
  content.persona.avatar_file = 'girl1.glb'
  assert.equal(firstProblem(content), null)
})

test('rincian discord wajib hanya bila dicentang', () => {
  const content = filled()
  assert.equal(firstProblem(content), null)
  content.initial_state.discord_present = true
  assert.match(firstProblem(content).message, /Konteks ketegangan belum diisi/)
  Object.assign(content.initial_state, { discord_context: 'c', discord_response: 'r' })
  assert.equal(firstProblem(content), null)
})

test('penghitung kalimat', () => {
  assert.equal(countSentences(''), 0)
  assert.equal(countSentences('Satu. Dua? Tiga'), 3)
  assert.equal(countSentences('IPK 3.5 turun.'), 1)
})

test('tiap isian punya teks bantu', () => {
  for (const f of [...STEPS.flatMap((s) => s.sections.flatMap((x) => x.fields)), ...FACT_FIELDS]) assert.ok(f.help, f.name)
})

test('kotak poin yang kosong dibuang saat disimpan', () => {
  const content = emptyScenario()
  content.persona.communication_style = ' singkat \n\n ragu \n'
  assert.equal(cleanContent(content).persona.communication_style, 'singkat\nragu')
  assert.equal(content.persona.communication_style, ' singkat \n\n ragu \n')
})

test('tiap isian teks punya contoh', () => {
  const fields = [...STEPS.flatMap((s) => s.sections.flatMap((x) => x.fields)), ...FACT_FIELDS]
  const missing = fields.filter((f) => ['text', 'textarea', 'number', 'points'].includes(f.type) && !f.placeholder?.startsWith('Contoh:'))
  assert.deepEqual(missing.map((f) => f.name), [])
})
