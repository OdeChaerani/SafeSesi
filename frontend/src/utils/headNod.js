// Penjadwal anggukan menyimak berbasis ekspresi (fungsi murni, dipakai ClientAvatar & diuji di Node).
// Anggukan bersifat episodik (1–2 anggukan halus lalu jeda) dengan kurva C1 (kecepatan 0 di awal,
// puncak, dan akhir) agar tidak terasa seperti ayunan metronom yang patah.

export const LISTEN_STYLE = {
  // nodAmp: radian total (dibagi ke leher & kepala); dur: detik per 1 anggukan;
  // gap: [min, max] detik jeda antar rangkaian anggukan; doubleChance: peluang anggukan ganda;
  // tilt: kemiringan kepala halus (radian); down: condong dasar kepala (radian, + = menunduk).
  neutral: { nodAmp: 0.085, dur: 0.95, gap: [2.6, 4.4], doubleChance: 0.35, tilt: 0.038, down: 0.008 },
  happy: { nodAmp: 0.115, dur: 0.80, gap: [1.9, 3.3], doubleChance: 0.55, tilt: 0.048, down: -0.012 },
  sad: { nodAmp: 0.055, dur: 1.35, gap: [3.6, 5.8], doubleChance: 0.15, tilt: 0.025, down: 0.035 },
  anxious: { nodAmp: 0.060, dur: 0.62, gap: [2.2, 4.0], doubleChance: 0.45, tilt: 0.012, down: 0.018 },
  tense: { nodAmp: 0, dur: 1.00, gap: [4.0, 6.0], doubleChance: 0, tilt: 0, down: -0.015 },
}

// Pembagian rotasi antara leher dan kepala (total = 1) agar anggukan tidak patah di satu sendi.
export const NECK_SHARE = 0.35
export const HEAD_SHARE = 0.65

const approach = (current, target, rate, dt) => current + (target - current) * (1 - Math.exp(-rate * dt))

const smoothstep = (x) => {
  const s = Math.max(0, Math.min(1, x))
  return s * s * (3 - 2 * s)
}

// Kurva 1 anggukan pada u in [0, 1]: turun sedikit lebih cepat (puncak di 0,40), lalu kembali naik halus.
export function nodPulse(u) {
  if (u <= 0 || u >= 1) return 0
  const peakAt = 0.4
  return u < peakAt ? smoothstep(u / peakAt) : smoothstep((1 - u) / (1 - peakAt))
}

export function createNodState() {
  return {
    wasActive: false,
    weight: 0,
    wait: 0.5,
    burstTime: -1,
    burstDur: 0.95,
    burstTotal: 0.95,
    burstAmp: 0,
    burstDouble: false,
    tiltSign: 1,
    pitch: 0,
    roll: 0,
    down: 0,
    tilt: 0,
  }
}

export function stepNod(state, delta, active, expression = 'neutral', rand = Math.random) {
  const dt = Math.max(0, Math.min(delta, 0.05))
  const style = LISTEN_STYLE[expression] || LISTEN_STYLE.neutral

  if (active && !state.wasActive) {
    // Tunggu sebentar setelah mulai menyimak agar anggukan tidak langsung menyentak di frame pertama.
    state.wait = 0.35 + rand() * 0.45
    state.tiltSign = rand() < 0.5 ? -1 : 1
  }
  state.wasActive = active

  state.weight = approach(state.weight, active ? 1 : 0, active ? 2.6 : 2.2, dt)
  state.down = approach(state.down, style.down, 2.5, dt)
  state.tilt = approach(state.tilt, style.tilt * state.tiltSign, 2.2, dt)

  // Jadwalkan rangkaian anggukan baru hanya saat aktif dan rangkaian sebelumnya sudah selesai.
  if (active && state.burstTime < 0 && style.nodAmp > 0) {
    state.wait -= dt
    if (state.wait <= 0) {
      const isDouble = rand() < style.doubleChance
      const dur = style.dur * (0.9 + rand() * 0.2)
      state.burstTime = 0
      state.burstDur = dur
      state.burstDouble = isDouble
      state.burstTotal = isDouble ? dur * 1.7 : dur
      state.burstAmp = style.nodAmp * (0.85 + rand() * 0.3)
      const [minGap, maxGap] = style.gap
      state.wait = minGap + rand() * (maxGap - minGap)
    }
  }

  let pulse = 0
  if (state.burstTime >= 0) {
    state.burstTime += dt
    if (state.burstTime >= state.burstTotal) {
      state.burstTime = -1
    } else {
      const d = state.burstDur
      pulse = nodPulse(state.burstTime / d)
      if (state.burstDouble) {
        pulse += 0.6 * nodPulse((state.burstTime - 0.8 * d) / (0.9 * d))
      }
    }
  }

  // Rangkaian yang sedang berjalan tetap diredam mulus saat berhenti menyimak atau saat ganti ekspresi.
  const ampScale = style.nodAmp > 0 ? 1 : 0
  const targetPitch = state.down * state.weight + pulse * state.burstAmp * ampScale
  const targetRoll = state.tilt * state.weight

  // Filter peredam akhir agar perpindahan ekspresi/status tidak pernah menghasilkan lompatan sudut.
  state.pitch = approach(state.pitch, targetPitch, 12, dt)
  state.roll = approach(state.roll, targetRoll, 6, dt)

  return { pitch: state.pitch, roll: state.roll, weight: state.weight }
}
