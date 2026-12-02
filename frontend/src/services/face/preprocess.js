// Pra-proses enet_b2_7 yang meniru jalur ONNX EmotiEffLib (emotiefflib/facial_analysis.py, commit 8de2d59):
//   x = cv2.resize(img, (260, 260)) / 255            (baris 403)  img = potongan wajah RGB uint8
//   x[..., i] = (x[..., i] - mean[i]) / std[i]       (baris 404-405)
//   return x.transpose(2, 0, 1).astype("float32")[np.newaxis, ...]   (baris 406)
// Keluaran model berupa logit; softmax di sini sama dengan baris 185-187.
import { MIN_FACE_CONFIDENCE, MIN_FACE_WIDTH_PX } from './thresholds.js'

export const INPUT_SIZE = 260
export const MEAN = [0.485, 0.456, 0.406]
export const STD = [0.229, 0.224, 0.225]
const FIXED_ONE = 2048 // OpenCV: koefisien interpolasi titik tetap 11 bit

/**
 * Resize bilinear uint8 ala cv2.resize(INTER_LINEAR): titik tetap 11 bit, tanpa antialias.
 * src: Uint8ClampedArray/Uint8Array dengan `channels` kanal berurutan (RGB atau RGBA).
 */
export function resizeLinear(src, sw, sh, dw, dh, channels = 3) {
  const scaleX = sw / dw
  const scaleY = sh / dh
  const xs = new Int32Array(dw)
  const xa = new Int32Array(dw * 2)
  for (let dx = 0; dx < dw; dx += 1) {
    let fx = (dx + 0.5) * scaleX - 0.5
    let sx = Math.floor(fx)
    fx -= sx
    if (sx < 0) { fx = 0; sx = 0 }
    if (sx >= sw - 1) { fx = 0; sx = sw - 1 }
    xs[dx] = sx
    xa[dx * 2] = Math.round((1 - fx) * FIXED_ONE)
    xa[dx * 2 + 1] = Math.round(fx * FIXED_ONE)
  }
  const out = new Uint8Array(dw * dh * channels)
  const rowA = new Int32Array(dw * channels)
  const rowB = new Int32Array(dw * channels)
  const horizontal = (sy, target) => {
    const base = sy * sw * channels
    for (let dx = 0; dx < dw; dx += 1) {
      const i0 = base + xs[dx] * channels
      const i1 = base + Math.min(xs[dx] + 1, sw - 1) * channels
      for (let c = 0; c < channels; c += 1) target[dx * channels + c] = src[i0 + c] * xa[dx * 2] + src[i1 + c] * xa[dx * 2 + 1]
    }
  }
  for (let dy = 0; dy < dh; dy += 1) {
    let fy = (dy + 0.5) * scaleY - 0.5
    let sy = Math.floor(fy)
    fy -= sy
    if (sy < 0) { fy = 0; sy = 0 }
    if (sy >= sh - 1) { fy = 0; sy = sh - 1 }
    const b0 = Math.round((1 - fy) * FIXED_ONE)
    const b1 = Math.round(fy * FIXED_ONE)
    horizontal(sy, rowA)
    horizontal(Math.min(sy + 1, sh - 1), rowB)
    for (let i = 0; i < rowA.length; i += 1) {
      // OpenCV VResizeLinear 8u: ((b0 * (S0 >> 4)) >> 16) + ((b1 * (S1 >> 4)) >> 16) + 2) >> 2
      out[dy * dw * channels + i] = (((b0 * (rowA[i] >> 4)) >> 16) + ((b1 * (rowB[i] >> 4)) >> 16) + 2) >> 2
    }
  }
  return out
}

/** Potongan wajah RGB uint8 (w x h) -> tensor float32 [1, 3, 260, 260] (CHW, ternormalisasi). */
export function toInputTensor(rgb, w, h) {
  const resized = resizeLinear(rgb, w, h, INPUT_SIZE, INPUT_SIZE, 3)
  const plane = INPUT_SIZE * INPUT_SIZE
  const tensor = new Float32Array(3 * plane)
  for (let i = 0; i < plane; i += 1) {
    for (let c = 0; c < 3; c += 1) tensor[c * plane + i] = (resized[i * 3 + c] / 255 - MEAN[c]) / STD[c]
  }
  return tensor
}

/** Dari RGBA (ImageData.data) ke RGB. */
export function rgbaToRgb(rgba, w, h) {
  const out = new Uint8Array(w * h * 3)
  for (let i = 0, j = 0; i < w * h * 4; i += 4, j += 3) {
    out[j] = rgba[i]
    out[j + 1] = rgba[i + 1]
    out[j + 2] = rgba[i + 2]
  }
  return out
}

/** Potong kotak (x, y, lebar, tinggi) dari gambar RGB; kotak dibulatkan ke bawah dan dibatasi ke tepi frame. */
// ADAPTASI SafeSesi (bukan bagian EmotiEffLib): kotak BlazeFace berbentuk persegi dan lebih pendek ~25-30% dari kotak MTCNN
// yang dipakai pipeline resminya (dahi/dagu terpotong). Uji 8 foto webcam, satu orang: tinggi x1,3 menurunkan selisih
// peluang antar potongan dari 0,17 ke 0,04 (rata-rata). Perlu divalidasi dengan lebih banyak pengguna.
export const FACE_BOX_HEIGHT_SCALE = 1.3

/** Kotak potong { x1, y1, x2, y2 } (piksel bulat, dalam frame) setelah tinggi diskalakan; pusat dan lebar tetap. */
export function scaledFaceBox(box, frameW, frameH, heightScale = FACE_BOX_HEIGHT_SCALE) {
  const grow = (box.height * (heightScale - 1)) / 2
  return {
    x1: Math.max(0, Math.trunc(box.x)),
    y1: Math.max(0, Math.trunc(box.y - grow)),
    x2: Math.min(frameW, Math.trunc(box.x + box.width)),
    y2: Math.min(frameH, Math.trunc(box.y + box.height + grow)),
  }
}

export function cropRgb(rgb, frameW, frameH, box, heightScale = FACE_BOX_HEIGHT_SCALE) {
  const { x1, y1, x2, y2 } = scaledFaceBox(box, frameW, frameH, heightScale)
  const w = x2 - x1
  const h = y2 - y1
  const out = new Uint8Array(w * h * 3)
  for (let y = 0; y < h; y += 1) out.set(rgb.subarray(((y1 + y) * frameW + x1) * 3, ((y1 + y) * frameW + x2) * 3), y * w * 3)
  return { rgb: out, width: w, height: h }
}

export function softmax(logits) {
  const max = Math.max(...logits)
  const exp = Array.from(logits, (v) => Math.exp(v - max))
  const sum = exp.reduce((a, b) => a + b, 0)
  return exp.map((v) => v / sum)
}

/**
 * Kelayakan satu frame. faces = [{ box: {x, y, width, height}, score }] dari pendeteksi.
 * Wajah terbesar dipakai; lebih dari satu wajah tetap dianalisis tetapi ditandai.
 * Hasil: { usable, reason, face, faceCount, confidence, multipleFaces }
 */
export function assessFrame(faces, limits = {}) {
  const { minConfidence = MIN_FACE_CONFIDENCE, minWidthPx = MIN_FACE_WIDTH_PX } = limits // limits hanya untuk halaman uji dev
  const faceCount = faces.length
  if (faceCount === 0) return { usable: false, reason: 'no_face', face: null, faceCount, confidence: null, multipleFaces: false }
  const face = faces.reduce((best, f) => (f.box.width * f.box.height > best.box.width * best.box.height ? f : best))
  const base = { face, faceCount, confidence: face.score, multipleFaces: faceCount > 1 }
  if (face.score < minConfidence) return { ...base, usable: false, reason: 'low_confidence' }
  if (face.box.width < minWidthPx) return { ...base, usable: false, reason: 'face_too_small' }
  return { ...base, usable: true, reason: null }
}
