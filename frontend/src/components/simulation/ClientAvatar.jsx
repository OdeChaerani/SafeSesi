import { Suspense, useEffect, useMemo, useRef } from 'react'
import { Canvas, useFrame } from '@react-three/fiber'
import { Euler, Quaternion, Vector3 } from 'three'
import { useAnimations, useGLTF } from '@react-three/drei'
import { HEAD_SHARE, NECK_SHARE, createNodState, stepNod } from '../../utils/headNod'

// Avatar Ready Player Me: tidak punya tulang rahang, tapi punya morph target jawOpen dan viseme_*.
// Animasi Idle diambil dari animations.glb (nama tulang sama dengan avatar).
const ANIMATIONS_URL = '/avatar/animations.glb'
// Bicara dengan gestur kesal (Ready Player Me), dipakai saat ekspresi 'tense'.
const TENSE_TALK_URL = '/animations/M_Talking_Variations_006.glb'
const TENSE_TALK = 'M_Talking_Variations_006'
// Bobot bukaan tiap viseme relatif terhadap jawOpen=1 (diukur dari geometri morph Ready Player Me).
// Dipakai untuk menjumlahkan dan membatasi total bukaan akhir agar tidak melampaui maxTotalMouthOpen.
const VISEME_OPEN_RATIO = {
  viseme_aa: 0.42, viseme_O: 0.49, viseme_E: 0.28, viseme_I: 0.21, viseme_U: 0.11,
  viseme_CH: 0.24, viseme_kk: 0.28, viseme_DD: 0.24, viseme_RR: 0.25, viseme_SS: 0.13,
  viseme_nn: 0.26, viseme_TH: 0.21, viseme_FF: 0.10, viseme_PP: 0,
}
const VISEMES = Object.keys(VISEME_OPEN_RATIO)

// ============================================================================
// PENYETEL BUKAAN MULUT & LIP-SYNC (ubah angka di blok ini untuk menyetel visual)
// ============================================================================
const MOUTH_TUNING = {
  // Pengali global bukaan mulut saat bicara (naik = bukaan lebih lebar, turun = lebih rapat).
  mouthOpenScale: 0.78,
  // Batas atas jawOpen akhir (0..1). Naik = rahang turun lebih jauh pada vokal terbuka.
  maxJawOpen: 0.22,
  // Batas atas total bukaan gabungan (jawOpen + viseme_* + ekspresi mulut) agar tumpang-tindih transisi tidak kebablasan.
  maxTotalMouthOpen: 0.36,
  // Bobot dasar bentuk viseme dari cue ElevenLabs (naik = bentuk bibir per fonem lebih tegas).
  visemeWeight: 0.78,
  // Pengali per viseme: meredam viseme tengah kalimat yang mudah mengekspos gigi (E, I, kk, DD, nn, CH),
  // sambil menjaga penutupan rapat bibir (PP) dan kejelasan vokal terbuka (aa, O).
  visemeScale: {
    viseme_aa: 0.85,
    viseme_O: 0.72,
    viseme_E: 0.56,
    viseme_I: 0.56,
    viseme_U: 0.85,
    viseme_CH: 0.56,
    viseme_kk: 0.56,
    viseme_DD: 0.56,
    viseme_RR: 0.60,
    viseme_SS: 0.65,
    viseme_nn: 0.56,
    viseme_TH: 0.56,
    viseme_FF: 0.65,
    viseme_PP: 1.0,
  },
  // Bukaan rahang (jawOpen) per viseme; kecil karena morph viseme RPM sudah membuka rahang.
  jawForViseme: {
    viseme_aa: 0.22, viseme_O: 0.15, viseme_E: 0.08, viseme_I: 0.06, viseme_U: 0.08,
    viseme_CH: 0.05, viseme_kk: 0.05, viseme_DD: 0.04, viseme_RR: 0.05, viseme_SS: 0.03,
    viseme_nn: 0.04, viseme_TH: 0.04, viseme_FF: 0.02, viseme_PP: 0,
  },
  // Parameter kompresi & penghalusan volume (dipakai saat cue viseme tidak ada):
  volumeNoiseFloor: 0.04,   // Ambang suara latar (di bawah ini dianggap diam).
  volumeCompression: 1.2,   // Kompresi soft-knee: naik = suara pelan lebih terbaca & puncak keras lebih landai.
  volumeJawGain: 0.26,      // Pengali jawOpen dari volume terkompresi.
  volumeVisemeAaGain: 0.48, // Pengali viseme_aa dari volume terkompresi.
  volumeAttackRate: 18,     // Kecepatan naik amplop volume (lebih besar = lebih cepat membuka).
  volumeReleaseRate: 10,    // Kecepatan turun amplop volume (lebih kecil = gerak mulut lebih halus).
  // Kecepatan transisi morph mulut (attack saat membuka, release saat menutup):
  mouthAttackRate: 26,
  mouthReleaseRate: 14,
  // Pengali morph mulut dari ekspresi wajah:
  restingExpression: 0.35,       // Bobot ekspresi saat diam.
  speakingMouthExpression: 0.40, // Pengali morph mulut umum (frown/press/shrug) saat bicara.
  speakingTeethMorphScale: 0.20, // Pengali morph yang menarik bibir & mengekspos gigi (smile/stretch/upperUp) saat bicara.
}

const TEETH_EXPOSING_MORPHS = new Set([
  'mouthUpperUpLeft',
  'mouthUpperUpRight',
  'mouthSmileLeft',
  'mouthSmileRight',
  'mouthStretchLeft',
  'mouthStretchRight',
])
const BLINK_TARGETS = ['eyeBlinkLeft', 'eyeBlinkRight']
// Tulang yang diluruskan tiap frame (urutan dari pinggul ke kepala). Objek di bawah dipakai ulang tiap frame.
const POSTURE_BONES = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head']
const POSTURE = new Euler()
const MIRROR = new Quaternion()
// Talking_0 menoleh 5–12° ke satu sisi dan Talking_2 memutar badan 19–27°: klien tampak tidak menghadap konselor.
// Talking_1 menoleh seimbang kiri-kanan, jadi hanya itu yang dipakai untuk bicara biasa.
const TALKING = 'Talking_1'
// ============================================================================
// PENYETEL EKSPRESI WAJAH (nilai awal konservatif berbasis ukur GLB; aman tanpa ekspos gigi)
// ============================================================================
const EXPRESSION_TUNING = {
  // Kecepatan perpindahan raut antar-kalimat saat bicara (~0,4 detik mencapai ~95% pada rate 7.5).
  // Naik = pindah raut lebih cepat/tajam; turun = lebih lambat/mengalun.
  speakingTransitionRate: 7.5,
  // Kecepatan melunak ke raut istirahat setelah selesai bicara (~1 detik pada rate 3).
  // Naik = cepat turun ke raut istirahat; turun = lebih lama bertahan sebelum melunak.
  restingTransitionRate: 3,
}

// Ekspresi wajah (morph ARKit) per label dari backend. Alis, kelopak, dan pipi dibuat tegas sebagai
// pembeda agar raut tetap jelas saat morph mulut diredam selama lip-sync.
// Catatan terukur GLB:
// - sad: eyeLookDown menggerakkan kelopak atas turun ~4,7 mm pada bobot 1,0 — pantau di browser agar
//   pupil tidak tampak tenggelam di balik kelopak atas.
// - happy: mouthDimple membentuk lesung pipi tanpa mengangkat bibir tengah, tetapi menambah paparan
//   gigi atas sekitar ±0,8 mm pada beberapa fonem (mis. viseme_E).
const EXPRESSIONS = {
  neutral: {},
  happy: {
    mouthSmileLeft: 0.65, mouthSmileRight: 0.65,
    mouthDimpleLeft: 0.50, mouthDimpleRight: 0.50,
    cheekSquintLeft: 0.85, cheekSquintRight: 0.85,
    eyeSquintLeft: 0.42, eyeSquintRight: 0.42,
    browOuterUpLeft: 0.35, browOuterUpRight: 0.35,
  },
  sad: {
    browInnerUp: 0.95,
    eyeLookDownLeft: 0.55, eyeLookDownRight: 0.55,
    eyeSquintLeft: 0.22, eyeSquintRight: 0.22,
    mouthFrownLeft: 0.85, mouthFrownRight: 0.85,
    mouthShrugLower: 0.35,
  },
  anxious: {
    browInnerUp: 0.70,
    browOuterUpLeft: 0.65, browOuterUpRight: 0.65,
    eyeWideLeft: 0.80, eyeWideRight: 0.80,
    mouthStretchLeft: 0.35, mouthStretchRight: 0.35,
    mouthPressLeft: 0.25, mouthPressRight: 0.25,
  },
  tense: {
    browDownLeft: 0.95, browDownRight: 0.95,
    eyeSquintLeft: 0.65, eyeSquintRight: 0.65,
    noseSneerLeft: 0.25, noseSneerRight: 0.25,
    mouthPressLeft: 0.55, mouthPressRight: 0.55,
    mouthFrownLeft: 0.30, mouthFrownRight: 0.30,
  },
}
const FACE_MORPHS = [...new Set(Object.values(EXPRESSIONS).flatMap(Object.keys))]
// Variasi gerak diam (napas dada & gerak kepala menyimak) per ekspresi; fase diintegrasikan agar perubahan ekspresi mulus.
const IDLE_STYLE = {
  neutral: { tempo: 1, sway: 1, pitchBias: 0 },
  happy: { tempo: 1.05, sway: 1.15, pitchBias: -0.01 },
  sad: { tempo: 0.72, sway: 0.65, pitchBias: 0.03 },
  anxious: { tempo: 1.38, sway: 1.25, pitchBias: 0.01 },
  tense: { tempo: 1.25, sway: 0.85, pitchBias: -0.015 },
}

function setMorph(meshes, name, value) {
  for (const mesh of meshes) {
    const i = mesh.morphTargetDictionary?.[name]
    if (i !== undefined) mesh.morphTargetInfluences[i] = value
  }
}

// Mendekat ke target secara halus, tidak bergantung frame rate.
const approach = (current, target, rate, delta) => current + (target - current) * (1 - Math.exp(-rate * delta))

// Kompresi soft-knee: menjaga gerak bibir pada volume sedang sambil melandaikan puncak suara keras.
function compressVolume(rawLevel) {
  const floor = MOUTH_TUNING.volumeNoiseFloor
  const x = Math.max(0, Math.min(1, (rawLevel - floor) / (1 - floor)))
  if (x <= 0) return 0
  const k = MOUTH_TUNING.volumeCompression
  return (x * (1 + k)) / (1 + k * x)
}

const headPos = new Vector3()
const HEAD_SIDE = 0.12 // meter di kanan tulang kepala (lebar kepala + jarak)
const HEAD_UP = 0.165 // meter di atas tulang kepala: sekitar dahi

function Avatar({ url, getSpeech, getExpression, expression, listening, onHeadScreen }) {
  const group = useRef()
  const { scene } = useGLTF(url)
  const { animations: baseClips } = useGLTF(ANIMATIONS_URL)
  const { animations: tenseClips } = useGLTF(TENSE_TALK_URL)
  const animations = useMemo(() => [...baseClips, ...tenseClips], [baseClips, tenseClips])
  // animations.glb punya track ke "Armature" dan tulang ujung (*_end) yang tidak ada di avatar; buang agar tidak memicu peringatan.
  // Hanya rotasi yang dipakai: track posisi/skala memaksakan ukuran kerangka Ready Player Me standar ke avatar lain
  // (mis. tulang mata man1 terdorong masuk ke kepala sehingga mata hilang).
  const clips = useMemo(
    () => animations.map((clip) => {
      const c = clip.clone()
      c.tracks = c.tracks.filter((t) => t.name.endsWith('.quaternion') && scene.getObjectByName(t.name.split('.')[0]))
      return c
    }),
    [animations, scene],
  )
  const { actions } = useAnimations(clips, group)
  const meshes = useMemo(() => {
    const found = []
    scene.traverse((o) => o.morphTargetDictionary && found.push(o))
    return found
  }, [scene])
  const head = useRef(null)
  const mouth = useRef({ jawOpen: 0, ...Object.fromEntries(VISEMES.map((v) => [v, 0])) })
  const volumeEnv = useRef(0)
  const speechGap = useRef(9) // detik sejak suara terakhir; jeda antar kalimat tidak boleh dianggap 'diam'
  const lastExpression = useRef('neutral')
  const talk = useRef(0) // 0 diam .. 1 bicara, untuk gerak kepala
  const listenHold = useRef(0) // sisa detik 'masih menyimak' agar jeda singkat antar status tidak memutus anggukan
  const nodState = useRef(createNodState()) // anggukan menyimak episodik berbasis ekspresi (kurva halus di headNod.js)
  const idleMotion = useRef({ weight: 0, quiet: 2, phase: 0, sway: 1, pitchBias: 0, nextTilt: 7, tiltStart: -1, tiltDur: 2.4, tiltSign: 1 })
  const blink = useRef({ next: 2, t: -1 })
  const face = useRef(Object.fromEntries(FACE_MORPHS.map((n) => [n, 0])))
  const pose = useRef('Idle') // animasi tubuh yang sedang jalan: Idle, atau Talking_* saat klien bicara

  const headTick = useRef(0)
  const headSent = useRef(null)
  const bones = useRef({})
  const eyes = useRef([])
  const mirrorPairs = useRef([]) // [tulang kiri, tulang kanan]
  const symmetry = useRef(1) // 1 = sisi kanan cermin sisi kiri (saat diam), 0 = mengikuti gestur bicara
  useEffect(() => {
    head.current = scene.getObjectByName('Head')
    bones.current = Object.fromEntries(POSTURE_BONES.map((n) => [n, scene.getObjectByName(n)]))
    eyes.current = ['LeftEye', 'RightEye'].map((n) => scene.getObjectByName(n)).filter(Boolean)
    const pairs = []
    scene.traverse((o) => {
      if (!o.isBone || !o.name.startsWith('Left') || o.name === 'LeftEye') return
      const right = scene.getObjectByName(`Right${o.name.slice(4)}`)
      if (right) pairs.push([o, right])
    })
    mirrorPairs.current = pairs
  }, [scene])

  useEffect(() => {
    const idle = actions.Idle
    idle?.reset().fadeIn(0.4).play()
    return () => idle?.fadeOut(0.3)
  }, [actions])

  useFrame((state, delta) => {
    // Batasi delta agar pindah tab / drop frame tidak membuat animasi dan jadwal anggukan melompat.
    const dt = Math.min(delta, 0.05)
    const speech = getSpeech?.() ?? null
    // Antar kalimat aliran, suara bisa kosong sesaat (kalimat berikut belum siap). Pose, gerak kepala dan
    // ekspresi tetap 'bicara' selama jeda singkat itu agar tidak bolak-balik Idle <-> Talking (patah).
    speechGap.current = speech ? 0 : speechGap.current + dt
    const talking = speechGap.current < 0.7
    if (speech) lastExpression.current = getExpression?.() || expression
    const activeExpression = talking ? lastExpression.current : expression
    const m = mouth.current

    // Tubuh: animasi bicara selama suara diputar (gestur kesal bila ekspresi 'tense'), Idle setelahnya.
    const next = !talking ? 'Idle' : activeExpression === 'tense' ? TENSE_TALK : TALKING
    if (next !== pose.current && actions[next]) {
      actions[pose.current]?.fadeOut(0.5)
      actions[next].reset().fadeIn(0.5).play()
      pose.current = next
    }

    // Ekspresi wajah diperbarui lebih dulu agar kontribusi morph mulut ikut dihitung dalam batas total bukaan.
    // Ekspresi penuh selama bicara (kecuali morph mulut yang menarik bibir/gigi), lalu melunak saat diam.
    const preset = EXPRESSIONS[activeExpression] || EXPRESSIONS.neutral
    const faceRate = talking ? EXPRESSION_TUNING.speakingTransitionRate : EXPRESSION_TUNING.restingTransitionRate
    for (const name of FACE_MORPHS) {
      let strength = MOUTH_TUNING.restingExpression
      if (talking) {
        if (TEETH_EXPOSING_MORPHS.has(name)) strength = MOUTH_TUNING.speakingTeethMorphScale
        else if (name.startsWith('mouth')) strength = MOUTH_TUNING.speakingMouthExpression
        else strength = 1
      }
      face.current[name] = approach(face.current[name], (preset[name] ?? 0) * strength, faceRate, dt)
      setMorph(meshes, name, face.current[name])
    }

    // Lip-sync: viseme dari cue ElevenLabs; bila cue tidak ada, pakai volume terkompresi + halus.
    const targets = { jawOpen: 0 }
    const targetVolume = speech && !speech.hasCues ? compressVolume(speech.level) : 0
    volumeEnv.current = approach(
      volumeEnv.current,
      targetVolume,
      targetVolume > volumeEnv.current ? MOUTH_TUNING.volumeAttackRate : MOUTH_TUNING.volumeReleaseRate,
      dt,
    )
    if (speech?.hasCues && speech.viseme) {
      const vScale = MOUTH_TUNING.visemeScale[speech.viseme] ?? 1
      const isClosure = speech.viseme === 'viseme_PP'
      targets[speech.viseme] =
        MOUTH_TUNING.visemeWeight * vScale * (isClosure ? 1 : MOUTH_TUNING.mouthOpenScale)
      targets.jawOpen =
        (MOUTH_TUNING.jawForViseme[speech.viseme] ?? 0.05) * MOUTH_TUNING.mouthOpenScale
    } else if (speech && !speech.hasCues) {
      targets.viseme_aa = volumeEnv.current * MOUTH_TUNING.volumeVisemeAaGain * MOUTH_TUNING.mouthOpenScale
      targets.jawOpen = volumeEnv.current * MOUTH_TUNING.volumeJawGain * MOUTH_TUNING.mouthOpenScale
    }
    for (const name of Object.keys(m)) {
      const target = targets[name] ?? 0
      const rate = target > m[name] ? MOUTH_TUNING.mouthAttackRate : MOUTH_TUNING.mouthReleaseRate
      m[name] = approach(m[name], target, rate, dt)
    }

    // Batas atas jawOpen & batas atas total bukaan gabungan (jawOpen + semua viseme aktif + ekspresi mulut).
    const exprOpen =
      ((face.current.mouthUpperUpLeft || 0) + (face.current.mouthUpperUpRight || 0)) * 0.11 +
      ((face.current.mouthLowerDownLeft || 0) + (face.current.mouthLowerDownRight || 0)) * 0.03 +
      ((face.current.mouthSmileLeft || 0) + (face.current.mouthSmileRight || 0)) * 0.05
    const cappedJaw = Math.min(MOUTH_TUNING.maxJawOpen, m.jawOpen)
    let visemeOpenSum = 0
    for (const name of VISEMES) visemeOpenSum += m[name] * VISEME_OPEN_RATIO[name]
    const mouthOpenSum = cappedJaw + visemeOpenSum
    const openBudget = Math.max(0, MOUTH_TUNING.maxTotalMouthOpen - exprOpen)
    const openScale = mouthOpenSum > openBudget && mouthOpenSum > 0 ? openBudget / mouthOpenSum : 1

    setMorph(meshes, 'jawOpen', Math.min(MOUTH_TUNING.maxJawOpen, cappedJaw * openScale))
    for (const name of VISEMES) {
      // Penutupan bilabial (viseme_PP) tidak membuka mulut, jadi tidak ikut dipangkas.
      setMorph(meshes, name, name === 'viseme_PP' ? m[name] : m[name] * openScale)
    }

    // Postur tegak menghadap konselor. Animasi memutar pinggul/punggung/kepala (Idle ~5°, gestur bicara sampai 13°),
    // menggeser pinggul ke samping (~5–9 cm), dan memiringkan punggung sehingga bahu tampak naik sebelah.
    // Putaran yaw & kemiringan samping seluruh tulang postur serta geser X pinggul dinolkan di semua pose agar
    // kepala tetap di sumbu kamera tanpa lompatan saat berpindah pose; condong depan (X) tetap.
    for (const name of POSTURE_BONES) {
      const bone = bones.current[name]
      if (!bone) continue
      POSTURE.setFromQuaternion(bone.quaternion, 'YXZ')
      POSTURE.z = 0
      POSTURE.y = 0
      bone.quaternion.setFromEuler(POSTURE)
      if (name === 'Hips') bone.position.x = 0
    }
    // Saat diam, sisi kanan = cermin sisi kiri: bahu & lengan Idle tidak simetris (5–7°) sehingga badan
    // tampak miring. Pose dasar ketiga avatar simetris sempurna, jadi cermin (x, -y, -z, w) aman.
    // Saat bicara, gestur animasi dipakai apa adanya (perpindahan halus ~0,5 detik).
    symmetry.current = approach(symmetry.current, pose.current === 'Idle' ? 1 : 0, 4, dt)
    if (symmetry.current > 0.001) {
      for (const [left, right] of mirrorPairs.current) {
        MIRROR.set(left.quaternion.x, -left.quaternion.y, -left.quaternion.z, left.quaternion.w)
        right.quaternion.slerp(MIRROR, symmetry.current)
      }
    }

    // Gabungkan gerak kepala (bicara, menyimak, diam prosedural) ke satu (pitch, yaw, roll) lalu bagi ke
    // leher & kepala agar rotasi tidak bertabrakan dan tidak patah di satu sendi.
    const t = state.clock.elapsedTime
    let headPitch = 0
    let headYaw = 0
    let headRoll = 0

    // Anggukan & miring kecil saat bicara, ditambahkan di atas animasi tubuh (mixer menimpa rotasi tiap frame).
    talk.current = approach(talk.current, talking ? 1 : 0, 4, dt)
    if (talk.current > 0.001) {
      headPitch += (Math.sin(t * 3.2) * 0.035 + Math.sin(t * 1.6) * 0.015) * talk.current
      headRoll += Math.cos(t * 2.1) * 0.025 * talk.current
      headYaw += Math.sin(t * 1.2) * 0.02 * talk.current
    }

    // Menyimak: anggukan episodik halus berbasis ekspresi selama konselor bicara / jawaban disiapkan; berhenti saat klien bicara.
    listenHold.current = listening ? 0.8 : Math.max(0, listenHold.current - dt)
    const nod = stepNod(nodState.current, dt, !talking && listenHold.current > 0, activeExpression)
    headPitch += nod.pitch
    headRoll += nod.roll

    // Variasi diam prosedural: napas dada selalu halus saat diam; ayunan & miring kepala diredam saat menyimak agar tidak bentrok.
    const im = idleMotion.current
    const style = IDLE_STYLE[activeExpression] || IDLE_STYLE.neutral
    im.quiet = talking ? 0 : im.quiet + dt
    im.weight = approach(im.weight, !talking && im.quiet > 1.8 ? 1 : 0, 2.2, dt)
    im.phase += dt * style.tempo
    im.sway = approach(im.sway, style.sway, 2, dt)
    im.pitchBias = approach(im.pitchBias, style.pitchBias, 2, dt)
    if (im.tiltStart < 0 && im.weight > 0.8 && nod.weight < 0.2 && t > im.nextTilt) {
      im.tiltStart = t
      im.tiltSign = Math.random() < 0.5 ? -1 : 1
    }
    let tilt = 0
    if (im.tiltStart >= 0) {
      const p = (t - im.tiltStart) / im.tiltDur
      tilt = p < 1 ? Math.sin(p * Math.PI) * 0.042 * im.tiltSign : 0
      if (p >= 1) {
        im.tiltStart = -1
        im.nextTilt = t + 7 + Math.random() * 7
      }
    }
    if (im.weight > 0.001) {
      const p = im.phase
      bones.current.Spine2?.rotateX(Math.sin(p * 1.35) * 0.014 * im.sway * im.weight)
      const idleHeadWeight = im.weight * (1 - nod.weight * 0.7)
      headPitch += ((Math.sin(p * 1.15) * 0.012 + Math.sin(p * 0.47) * 0.008) * im.sway + im.pitchBias) * idleHeadWeight
      headRoll += (Math.cos(p * 0.73) * 0.014 * im.sway + tilt) * idleHeadWeight
      headYaw += Math.sin(p * 0.59) * 0.016 * im.sway * idleHeadWeight
    }

    const neck = bones.current.Neck
    if (neck && (headPitch || headYaw || headRoll)) {
      neck.rotateY(headYaw * NECK_SHARE).rotateX(headPitch * NECK_SHARE).rotateZ(headRoll * NECK_SHARE)
    }
    if (head.current && (headPitch || headYaw || headRoll)) {
      head.current.rotateY(headYaw * HEAD_SHARE).rotateX(headPitch * HEAD_SHARE).rotateZ(headRoll * HEAD_SHARE)
    }

    // Arahkan kedua mata ke kamera setelah Head selesai diperbarui di semua pose (Idle maupun Talking).
    for (const eye of eyes.current) eye.lookAt(state.camera.position)

    // Kedip setiap 2–5 detik, selama ~150 ms.
    const b = blink.current
    if (b.t < 0 && t > b.next) b.t = t
    let closed = 0
    if (b.t >= 0) {
      const p = (t - b.t) / 0.15
      closed = p < 1 ? Math.sin(p * Math.PI) : 0
      if (p >= 1) {
        b.t = -1
        b.next = t + 2 + Math.random() * 3
      }
    }
    BLINK_TARGETS.forEach((n) => setMorph(meshes, n, closed))

    // Laporkan letak sisi kepala di layar (persen kanvas) agar gelembung ucapan bisa ditaruh di sampingnya.
    if (onHeadScreen && head.current && ++headTick.current % 30 === 1) {
      head.current.getWorldPosition(headPos)
      headPos.x += HEAD_SIDE
      headPos.y += HEAD_UP
      headPos.project(state.camera)
      const x = Math.round(((headPos.x + 1) / 2) * 1000) / 10
      const y = Math.round(((1 - headPos.y) / 2) * 1000) / 10
      if (x !== headSent.current?.x || y !== headSent.current?.y) onHeadScreen((headSent.current = { x, y }))
    }
  })

  return <primitive ref={group} object={scene} position={[0, -1.52, 0]} />
}

export default function ClientAvatar({ url, getSpeech, getExpression, expression = 'neutral', listening = false, onHeadScreen }) {
  return (
    // Kamera dekat & sejajar mata: klien terlihat dari dada ke atas, seperti duduk di seberang meja.
    // Latar transparan; ruangan dan meja berupa gambar di VirtualClientStage.
    <Canvas camera={{ position: [0, -0.05, 1.27], fov: 33 }} dpr={[1, 2]} gl={{ alpha: true, antialias: true }}>
      <ambientLight intensity={0.85} />
      <directionalLight position={[-1.5, 1.8, 2]} intensity={1.5} color="#fff4e2" />
      <directionalLight position={[2, 1, -1]} intensity={0.4} color="#f5b51b" />
      <Suspense fallback={null}>
        <Avatar url={url} getSpeech={getSpeech} getExpression={getExpression} expression={expression} listening={listening} onHeadScreen={onHeadScreen} />
      </Suspense>
    </Canvas>
  )
}

// Satu per satu: useGLTF.clear dengan array menghapus kunci gabungan, bukan tiap berkas.
ClientAvatar.clearCache = (url) => [url, ANIMATIONS_URL, TENSE_TALK_URL].forEach((u) => useGLTF.clear(u))
