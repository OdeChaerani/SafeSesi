import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'
import { isOnboardingPending, PROGRESS_EVENT, readProgress, routeDone, writeProgress } from '../src/components/tour/onboardingProgress.js'
import { practiceApi, PRACTICE_ENDED_EVENT, PRACTICE_REPLIED_EVENT, resetPractice, PRACTICE_FIRST_LINE } from '../src/services/practiceApi.js'

globalThis.window = new EventTarget() // dispatchEvent dipakai kemajuan onboarding dan ruang latihan

const memory = () => {
  const data = new Map()
  return { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => data.set(k, v) }
}

test('akun tanpa catatan dianggap belum memulai, dan catatan rusak tidak membuat galat', () => {
  const store = memory()
  assert.deepEqual(readProgress(7, store), { status: 'new', step: 0 })
  store.setItem('safesesi_onboarding:7', '{rusak')
  assert.deepEqual(readProgress(7, store), { status: 'new', step: 0 })
  store.setItem('safesesi_onboarding:7', JSON.stringify({ status: 'aneh', step: 2 }))
  assert.equal(readProgress(7, store).status, 'new')
})

test('kemajuan tersimpan per akun dan memberi tahu pendengar', () => {
  const store = memory()
  let notified = 0
  window.addEventListener(PROGRESS_EVENT, () => (notified += 1))
  writeProgress(1, { status: 'active', step: 3 }, store)
  assert.deepEqual(readProgress(1, store), { status: 'active', step: 3 })
  assert.deepEqual(readProgress(2, store), { status: 'new', step: 0 })
  assert.equal(notified, 1)
})

test('akun mahasiswa, dosen, dan admin yang belum selesai dianggap tertunda', () => {
  const store = memory()
  assert.equal(isOnboardingPending(1, 'student', store), true)
  assert.equal(isOnboardingPending(1, 'lecturer', store), true)
  assert.equal(isOnboardingPending(1, 'admin', store), true)
  assert.equal(isOnboardingPending(1, 'unknown', store), false)
  assert.equal(isOnboardingPending(undefined, 'student', store), false)
  writeProgress(1, { status: 'active', step: 4 }, store)
  assert.equal(isOnboardingPending(1, 'student', store), true)
  assert.equal(isOnboardingPending(1, 'lecturer', store), true)
  assert.equal(isOnboardingPending(1, 'admin', store), true)
  writeProgress(1, { status: 'skipped', step: 4 }, store)
  assert.equal(isOnboardingPending(1, 'student', store), false)
  assert.equal(isOnboardingPending(1, 'lecturer', store), false)
  writeProgress(1, { status: 'done', step: 13 }, store)
  assert.equal(isOnboardingPending(1, 'admin', store), false)
})

test('syarat rute cocok dengan teks persis atau pola', () => {
  assert.equal(routeDone({ type: 'route', path: '/latihan-pengantar' }, '/latihan-pengantar'), true)
  assert.equal(routeDone({ type: 'route', path: '/latihan-pengantar' }, '/latihan-pengantar/x'), false)
  assert.equal(routeDone({ type: 'route', path: /^\/a\/[^/]+$/ }, '/a/9'), true)
  assert.equal(routeDone({ type: 'click', target: 'x' }, '/a/9'), false)
})

test('ruang latihan: klien menjawab dari skrip, sesi berakhir, dan kejadiannya diumumkan', async () => {
  const seen = []
  window.addEventListener(PRACTICE_REPLIED_EVENT, () => seen.push('replied'))
  window.addEventListener(PRACTICE_ENDED_EVENT, () => seen.push('ended'))
  resetPractice()
  assert.equal((await practiceApi.getSession()).turns.length, 0)

  const first = await practiceApi.sendTurn('contoh', { content: 'Halo', start_ms: 1000, end_ms: 1000 })
  assert.equal(first.suggest_end, false, 'tidak ada banner saran mengakhiri sesi di ruang latihan')
  assert.ok(first.content.length > 0)
  assert.equal((await practiceApi.getSession()).turns.length, 2)


  await practiceApi.endSession('contoh')
  assert.equal((await practiceApi.getSession()).status, 'completed')
  assert.ok(seen.includes('replied') && seen.includes('ended'))

  resetPractice()
  assert.equal((await practiceApi.getSession()).turns.length, 0)
  assert.equal((await practiceApi.getSession()).status, 'in_progress')
  const speech = await practiceApi.getClientAudio('contoh', 2)
  assert.ok(speech.audio.byteLength > 1000, 'suara latihan berupa rekaman tersimpan, bukan panggilan ke backend')
  assert.ok(speech.visemes.length > 0 && speech.visemes.every((v) => v.end_ms > v.start_ms), 'bibir avatar mengikuti isyarat rekaman')
  assert.equal(speech.charEndMs.length, (await practiceApi.sendTurn('contoh', { content: 'x' })).content.length, 'waktu per huruf cocok dengan teks jawaban')

  const firstLine = (await practiceApi.transcribeAudio()).text
  assert.equal(firstLine, PRACTICE_FIRST_LINE, 'rekaman pertama menghasilkan kalimat yang diminta langkah pengenalan')
  assert.deepEqual((await practiceApi.transcribeAudio()).words, [])
})

let server
before(async () => {
  server = await createServer({ root: process.cwd(), server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'silent' })
})
after(() => server.close())

const sourceFiles = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
  const p = join(dir, e.name)
  return e.isDirectory() ? sourceFiles(p) : /\.jsx$/.test(e.name) ? [readFileSync(p, 'utf8')] : []
})

test('langkah onboarding semua peran: id unik, jenis syarat dikenal, dan semua sasaran ada di kode', async () => {
  const { getOnboardingConfig } = await server.ssrLoadModule('/src/components/tour/onboardingSteps.js')
  const source = sourceFiles(join(process.cwd(), 'src')).join('\n')
  // Menu samping dibangun dari daftar (data-tour={`nav-${id}`}); selebihnya harus tertulis di kode sebagai teks.
  const exists = (target) => target.startsWith('nav-') || source.includes(`"${target}"`) || source.includes(`'${target}'`)
  for (const role of ['student', 'lecturer', 'admin']) {
    const config = getOnboardingConfig(role)
    assert.ok(config, `${role}: konfigurasi onboarding harus ada`)
    const steps = config.steps
    const ids = steps.map((s) => s.id)
    assert.equal(new Set(ids).size, ids.length, `${role}: id harus unik`)
    for (const step of steps) {
      assert.ok(['route', 'click', 'input', 'event', 'manual'].includes(step.done.type), `${role}/${step.id}: jenis syarat`)
      for (const target of [].concat(step.target ?? [])) assert.ok(exists(target), `${role}/${step.id}: sasaran ${target} tidak ditemukan`)
      if (step.done.target) assert.ok(exists(step.done.target), `${role}/${step.id}: sasaran syarat ${step.done.target} tidak ditemukan`)
      if (step.at) assert.ok(step.goTo, `${role}/${step.id}: langkah dengan halaman khusus butuh goTo`)
      if (step.skipTo) assert.ok(ids.indexOf(step.skipTo) > ids.indexOf(step.id), `${role}/${step.id}: skipTo harus langkah sesudahnya`)
      if (step.empty) assert.ok(exists(step.empty.target) && step.empty.text, `${role}/${step.id}: keadaan kosong`)
      if (step.needs) {
        assert.ok(step.needs.path || exists(step.needs.target), `${role}/${step.id}: sasaran needs tidak ditemukan`)
        assert.ok(ids.includes(step.needs.reopenAt) && ids.indexOf(step.needs.reopenAt) < ids.indexOf(step.id), `${role}/${step.id}: reopenAt harus langkah sebelumnya`)
      }
    }
    assert.ok(steps[0].modal && steps.at(-1).modal, `${role}: sambutan dan penutup berupa kartu tengah`)
  }
  assert.equal(getOnboardingConfig('unknown'), null)
})
