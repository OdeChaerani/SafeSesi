// Tes unit pengamatan wajah: node --test tests/  (tanpa browser, tanpa model).
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import test from 'node:test'
import { DISPLAY_ORDER, LABEL_OF, MODEL_CLASSES, scoresByExpression, topExpression } from '../src/services/face/labels.js'
import { FACE_BOX_HEIGHT_SCALE, INPUT_SIZE, assessFrame, cropRgb, resizeLinear, softmax, toInputTensor } from '../src/services/face/preprocess.js'

const face = (x, y, width, height, score = 0.9) => ({ box: { x, y, width, height }, score })

test('pemetaan label: indeks model EmotiEffLib -> enum database -> label BRD', () => {
  // Urutan resmi enet_b2_7 (emotiefflib/facial_analysis.py baris 81-90, commit 8de2d59)
  assert.deepEqual(MODEL_CLASSES.map((c) => c.source), ['Anger', 'Disgust', 'Fear', 'Happiness', 'Neutral', 'Sadness', 'Surprise'])
  assert.deepEqual(MODEL_CLASSES.map((c) => c.index), [0, 1, 2, 3, 4, 5, 6])
  assert.deepEqual(MODEL_CLASSES.map((c) => c.expression), ['angry', 'disgust', 'fear', 'happy', 'neutral', 'sad', 'surprise'])
  assert.equal(LABEL_OF.happy, 'senang')
  assert.equal(LABEL_OF.angry, 'marah')
  // Urutan tampilan BRD berbeda dari urutan model, dan memuat tepat kelas yang sama
  assert.deepEqual(DISPLAY_ORDER, ['neutral', 'happy', 'sad', 'angry', 'disgust', 'fear', 'surprise'])
  assert.deepEqual([...DISPLAY_ORDER].sort(), MODEL_CLASSES.map((c) => c.expression).sort())
})

test('peluang dipetakan ke enum yang benar, bukan ke urutan BRD', () => {
  const probs = [0.01, 0.02, 0.03, 0.7, 0.2, 0.02, 0.02] // indeks 3 = Happiness
  const scores = scoresByExpression(probs)
  assert.equal(scores.happy, 0.7)
  assert.equal(scores.neutral, 0.2)
  assert.equal(scores.sad, 0.02)
  assert.deepEqual(topExpression(scores), { expression: 'happy', score: 0.7 })
  assert.throws(() => scoresByExpression([1, 2, 3]))
})

test('softmax: jumlah 1, urutan terjaga, stabil untuk logit besar', () => {
  const p = softmax([2, 1, 0.1, -1, 5, 0, 0])
  assert.ok(Math.abs(p.reduce((a, b) => a + b) - 1) < 1e-12)
  assert.equal(p.indexOf(Math.max(...p)), 4)
  assert.ok(softmax([1000, 999, 0]).every(Number.isFinite))
})

test('kelayakan frame: tanpa wajah, skor rendah, wajah kecil, layak', () => {
  assert.deepEqual(assessFrame([]), { usable: false, reason: 'no_face', face: null, faceCount: 0, confidence: null, multipleFaces: false })
  assert.equal(assessFrame([face(0, 0, 300, 300, 0.49)]).reason, 'low_confidence')
  assert.equal(assessFrame([face(0, 0, 79, 79, 0.9)]).reason, 'face_too_small') // batas 80 px, tanpa syarat persentase frame
  assert.equal(assessFrame([face(0, 0, 80, 80, 0.9)]).usable, true)
  assert.equal(assessFrame([face(0, 0, 84, 84, 0.97)]).usable, true) // wajah 13% dari frame 640 (uji webcam) tetap layak
  assert.equal(assessFrame([face(0, 0, 200, 200, 0.5)]).usable, true) // skor tepat di ambang layak
})

test('beberapa wajah: yang terbesar dipakai dan ditandai', () => {
  const result = assessFrame([face(0, 0, 150, 150, 0.95), face(300, 50, 220, 220, 0.8), face(10, 10, 90, 90, 0.99)])
  assert.equal(result.faceCount, 3)
  assert.equal(result.multipleFaces, true)
  assert.equal(result.face.box.width, 220)
  assert.equal(result.usable, true)
  assert.equal(assessFrame([face(0, 0, 200, 200)]).multipleFaces, false)
})

test('pemotongan: dibulatkan ke bawah dan dibatasi ke tepi frame', () => {
  const w = 10, h = 8
  const rgb = Uint8Array.from({ length: w * h * 3 }, (_, i) => i % 251)
  const inside = cropRgb(rgb, w, h, { x: 2.9, y: 1.9, width: 4.9, height: 3.9 }, 1) // x 2..7, y 1..5 (dibulatkan ke bawah)
  assert.deepEqual([inside.width, inside.height], [5, 4])
  assert.equal(inside.rgb[0], rgb[(1 * w + 2) * 3])
  const clamped = cropRgb(rgb, w, h, { x: -5, y: -3, width: 20, height: 20 }, 1)
  assert.deepEqual([clamped.width, clamped.height], [w, h])
  assert.deepEqual(Array.from(clamped.rgb), Array.from(rgb))
})

test('pemotongan: tinggi kotak x1,3 dengan pusat dan lebar tetap, dibatasi tepi frame', () => {
  assert.equal(FACE_BOX_HEIGHT_SCALE, 1.3)
  const rgb = new Uint8Array(100 * 200 * 3)
  const mid = cropRgb(rgb, 100, 200, { x: 20, y: 60, width: 40, height: 40 }) // tinggi 40 -> 52, y 54..106
  assert.deepEqual([mid.width, mid.height], [40, 52])
  const edge = cropRgb(rgb, 100, 200, { x: 20, y: 0, width: 40, height: 40 }) // atas terpotong di y=0, bawah tumbuh 6
  assert.deepEqual([edge.width, edge.height], [40, 46])
})

test('tensor masukan: bentuk dan normalisasi ImageNet', () => {
  const rgb = new Uint8Array(40 * 40 * 3).fill(255)
  const t = toInputTensor(rgb, 40, 40)
  assert.equal(t.length, 3 * INPUT_SIZE * INPUT_SIZE)
  assert.ok(Math.abs(t[0] - (1 - 0.485) / 0.229) < 1e-5) // kanal R
  assert.ok(Math.abs(t[INPUT_SIZE * INPUT_SIZE] - (1 - 0.456) / 0.224) < 1e-5) // kanal G
  assert.ok(Math.abs(t[2 * INPUT_SIZE * INPUT_SIZE] - (1 - 0.406) / 0.225) < 1e-5) // kanal B
})

const fixture = new URL('./fixtures/resize_cases.json', import.meta.url)
test('resize meniru cv2.resize (selisih maks 1 tingkat pada <1% piksel)', { skip: !existsSync(fixture) && 'fixture lokal tidak disertakan di repo' }, () => {
  const { cases } = JSON.parse(readFileSync(fixture))
  for (const c of cases) {
    const want = Buffer.from(c.expected, 'base64')
    const got = resizeLinear(Buffer.from(c.rgb, 'base64'), c.w, c.h, 260, 260, 3)
    let diff = 0, max = 0
    for (let i = 0; i < want.length; i += 1) { const d = Math.abs(got[i] - want[i]); if (d) diff += 1; if (d > max) max = d }
    assert.ok(max <= 1, `${c.w}x${c.h}: selisih maks ${max}`)
    assert.ok(diff / want.length < 0.03, `${c.w}x${c.h}: ${diff} piksel berbeda`)
  }
})
