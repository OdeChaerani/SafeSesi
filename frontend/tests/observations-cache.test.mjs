// getObservations dipakai dua tab; permintaan harus dibagi, dan kegagalan tidak boleh tersimpan.
import assert from 'node:assert/strict'
import { after, before, test } from 'node:test'
import { createServer } from 'vite'

let server
let getObservations
const realFetch = globalThis.fetch
let calls = 0
let status = 200

before(async () => {
  globalThis.fetch = async () => {
    calls += 1
    return new Response(JSON.stringify(status === 200 ? { vocal: {}, face: {} } : { detail: 'gagal' }), { status, headers: { 'Content-Type': 'application/json' } })
  }
  server = await createServer({ root: process.cwd(), server: { middlewareMode: true, ws: false }, appType: 'custom', logLevel: 'silent' })
  ;({ getObservations } = await server.ssrLoadModule('/src/services/sessions.js'))
})
after(async () => {
  globalThis.fetch = realFetch
  await server.close()
})

test('dua pemanggil untuk sesi yang sama memakai satu permintaan', async () => {
  calls = 0
  status = 200
  const [a, b] = await Promise.all([getObservations(101), getObservations(101)])
  assert.equal(calls, 1)
  assert.deepEqual(a, b)
  await getObservations(101)
  assert.equal(calls, 1) // pemanggilan berikutnya (pindah tab) juga dari cache
})

test('sesi berbeda tidak berbagi permintaan', async () => {
  calls = 0
  await getObservations(201)
  await getObservations(202)
  assert.equal(calls, 2)
})

test('permintaan yang gagal tidak disimpan: percobaan ulang meminta lagi', async () => {
  calls = 0
  status = 500
  await assert.rejects(getObservations(301))
  status = 200
  await new Promise((resolve) => setTimeout(resolve, 0)) // beri kesempatan cache membuang entri yang gagal
  const data = await getObservations(301)
  assert.equal(calls, 2)
  assert.ok(data)
})
