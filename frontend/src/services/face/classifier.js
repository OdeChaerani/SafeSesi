// Klasifikasi ekspresi enet_b2_7 di browser (onnxruntime-web, WASM). Inferensi dijalankan di thread utama
// (env.wasm.proxy = false; worker proxy bawaan gagal di build produksi). Gambar tidak keluar dari browser.
import * as ort from 'onnxruntime-web/wasm'
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url'
import { scoresByExpression } from './labels.js'
import { INPUT_SIZE, softmax, toInputTensor } from './preprocess.js'

export const MODEL_URL = '/models/enet_b2_7.onnx'

let sessionPromise = null

export function loadClassifier() {
  if (!sessionPromise) {
    ort.env.wasm.wasmPaths = { wasm: wasmUrl } // berkas wasm dilayani lokal (tanpa CDN)
    // shortcut: tanpa worker proxy (di build produksi worker-nya error "document is not defined");
    // upgrade ke Worker sendiri bila avatar/suara tersendat saat inferensi.
    ort.env.wasm.proxy = false
    sessionPromise = ort.InferenceSession.create(MODEL_URL, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
    sessionPromise.catch(() => { sessionPromise = null })
  }
  return sessionPromise
}

/** Potongan wajah RGB uint8 -> { scores: { enum: peluang }, logits }. Model mengeluarkan logit; softmax di sini. */
export async function classifyFace(rgb, width, height) {
  const session = await loadClassifier()
  const input = new ort.Tensor('float32', toInputTensor(rgb, width, height), [1, 3, INPUT_SIZE, INPUT_SIZE])
  const { output } = await session.run({ input })
  const logits = Array.from(output.data)
  return { scores: scoresByExpression(softmax(logits)), logits }
}
