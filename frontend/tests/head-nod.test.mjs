import assert from 'node:assert/strict'
import test from 'node:test'
import { LISTEN_STYLE, createNodState, nodPulse, stepNod } from '../src/utils/headNod.js'

const FIXED_DT = 1 / 60

test('nodPulse mulai dan berakhir di 0, mencapai puncak 1, dan bergerak mulus', () => {
  assert.equal(nodPulse(0), 0)
  assert.equal(nodPulse(1), 0)
  assert.equal(nodPulse(-0.2), 0)
  assert.equal(nodPulse(1.2), 0)
  assert.ok(Math.abs(nodPulse(0.4) - 1) < 1e-6)

  let prev = nodPulse(0)
  for (let i = 1; i <= 200; i += 1) {
    const val = nodPulse(i / 200)
    assert.ok(val >= 0 && val <= 1)
    assert.ok(Math.abs(val - prev) < 0.03, `lompatan terlalu besar di u=${i / 200}`)
    prev = val
  }
})

test('masuk status menyimak tidak langsung menyentak ke puncak anggukan', () => {
  const s = createNodState()
  const first = stepNod(s, FIXED_DT, true, 'happy', () => 0.5)
  assert.ok(Math.abs(first.pitch) < 0.005)
  assert.ok(Math.abs(first.roll) < 0.005)
})

test('anggukan bersifat episodik dan halus selama menyimak (termasuk anggukan ganda)', () => {
  const s = createNodState()
  let maxPitch = 0
  let maxStep = 0
  let prevPitch = 0
  let dippedAfterPeak = false

  // rand = 0.0 selalu memicu doubleChance untuk happy
  for (let i = 0; i < 60 * 6; i += 1) {
    const out = stepNod(s, FIXED_DT, true, 'happy', () => 0.0)
    const step = Math.abs(out.pitch - prevPitch)
    if (step > maxStep) maxStep = step
    if (out.pitch > maxPitch) maxPitch = out.pitch
    if (maxPitch > 0.05 && out.pitch < 0.025) dippedAfterPeak = true
    prevPitch = out.pitch
  }

  assert.ok(maxPitch > 0.06, `anggukan happy harus jelas (maxPitch=${maxPitch})`)
  assert.ok(maxPitch < 0.14, `anggukan tidak boleh berlebihan (maxPitch=${maxPitch})`)
  assert.ok(maxStep < 0.015, `perubahan per frame harus halus (maxStep=${maxStep})`)
  assert.ok(dippedAfterPeak, 'anggukan harus kembali turun/istirahat di antara rangkaian')
})

test('ekspresi tense tidak mengangguk dan tidak memiringkan kepala', () => {
  const s = createNodState()
  for (let i = 0; i < 60 * 8; i += 1) {
    const out = stepNod(s, FIXED_DT, true, 'tense', () => 0.1)
    assert.ok(out.pitch <= 0.001, `tense tidak boleh menunduk (pitch=${out.pitch})`)
    assert.ok(Math.abs(out.roll) < 0.001, `tense tidak boleh miring (roll=${out.roll})`)
  }
})

test('ekspresi tidak dikenal jatuh ke neutral dan berhenti menyimak kembali ke 0', () => {
  const s = createNodState()
  for (let i = 0; i < 60 * 3; i += 1) stepNod(s, FIXED_DT, true, 'unknown_expr', () => 0.4)
  for (let i = 0; i < 60 * 3; i += 1) stepNod(s, FIXED_DT, false, 'unknown_expr', () => 0.4)
  assert.ok(Math.abs(s.pitch) < 0.005)
  assert.ok(Math.abs(s.roll) < 0.005)
  assert.ok(LISTEN_STYLE.happy.nodAmp > LISTEN_STYLE.sad.nodAmp)
})

test('delta besar (mis. ganti tab) tidak membuat sudut melompat', () => {
  const s = createNodState()
  const out = stepNod(s, 5.0, true, 'happy', () => 0.2)
  assert.ok(Math.abs(out.pitch) < 0.02)
  assert.ok(Math.abs(out.roll) < 0.02)
})
