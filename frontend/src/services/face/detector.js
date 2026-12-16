// Pendeteksi wajah MediaPipe BlazeFace (short-range) di browser. Berkas wasm dan model dilayani lokal,
// tanpa CDN. Hasil: kotak dan skor saja; gambar tidak dikirim ke mana pun.
import { FaceDetector } from '@mediapipe/tasks-vision'
import loaderUrl from '@mediapipe/tasks-vision/vision_wasm_internal.js?url'
import binaryUrl from '@mediapipe/tasks-vision/vision_wasm_internal.wasm?url'

export const DETECTOR_MODEL_URL = '/models/blaze_face_short_range.tflite'
// Pendeteksi dibuat longgar agar wajah berskor rendah tetap tercatat (ditandai tidak layak oleh assessFrame,
// bukan hilang diam-diam). Ambang kelayakan ada di thresholds.js.
const DETECTION_FLOOR = 0.3

let detectorPromise = null

export function loadDetector() {
  if (!detectorPromise) {
    detectorPromise = FaceDetector.createFromOptions(
      { wasmLoaderPath: loaderUrl, wasmBinaryPath: binaryUrl },
      { baseOptions: { modelAssetPath: DETECTOR_MODEL_URL, delegate: 'CPU' }, runningMode: 'IMAGE', minDetectionConfidence: DETECTION_FLOOR },
    )
    detectorPromise.catch(() => { detectorPromise = null })
  }
  return detectorPromise
}

/** image: canvas atau ImageData. Hasil: [{ box: { x, y, width, height }, score }] (piksel pada gambar). */
export async function detectFaces(image) {
  const detector = await loadDetector()
  return detector.detect(image).detections.map((d) => ({
    box: { x: d.boundingBox.originX, y: d.boundingBox.originY, width: d.boundingBox.width, height: d.boundingBox.height },
    score: d.categories[0]?.score ?? 0,
  }))
}
