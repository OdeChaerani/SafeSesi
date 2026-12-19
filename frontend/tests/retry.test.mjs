import assert from 'node:assert/strict'
import test from 'node:test'
import { isTransientError, withRetry } from '../src/utils/retry.js'

const noSleep = () => Promise.resolve()

test('hanya galat jaringan dan 5xx yang dianggap sementara', () => {
  assert.equal(isTransientError({ status: 0 }), true)
  assert.equal(isTransientError({ status: 502 }), true)
  assert.equal(isTransientError({ status: 422 }), false)
  assert.equal(isTransientError(new Error('x')), false)
})

test('berhasil di percobaan ulang setelah gagal sementara', async () => {
  let calls = 0
  const result = await withRetry(async () => {
    calls += 1
    if (calls < 3) throw { status: 502 }
    return 'ok'
  }, { sleep: noSleep })
  assert.equal(result, 'ok')
  assert.equal(calls, 3)
})

test('berhenti setelah batas ulang dan melempar galat terakhir', async () => {
  let calls = 0
  await assert.rejects(
    withRetry(async () => { calls += 1; throw { status: 0 } }, { retries: 2, sleep: noSleep }),
    { status: 0 },
  )
  assert.equal(calls, 3)
})

test('galat 4xx tidak diulang', async () => {
  let calls = 0
  await assert.rejects(withRetry(async () => { calls += 1; throw { status: 422 } }, { sleep: noSleep }), { status: 422 })
  assert.equal(calls, 1)
})
