// Pemetaan eksplisit indeks keluaran enet_b2_7 -> enum database `facial_expression` -> label BRD.
// Sumber urutan: EmotiEffLib emotiefflib/facial_analysis.py baris 81-90 (commit 8de2d59), model "_7":
// 0 Anger, 1 Disgust, 2 Fear, 3 Happiness, 4 Neutral, 5 Sadness, 6 Surprise.
// Urutan ini BERBEDA dari urutan BRD (netral, senang, sedih, marah, jijik, takut, terkejut); jangan memakai
// indeks sebagai urutan tampilan.
export const MODEL_CLASSES = [
  { index: 0, source: 'Anger', expression: 'angry', label: 'marah' },
  { index: 1, source: 'Disgust', expression: 'disgust', label: 'jijik' },
  { index: 2, source: 'Fear', expression: 'fear', label: 'takut' },
  { index: 3, source: 'Happiness', expression: 'happy', label: 'senang' },
  { index: 4, source: 'Neutral', expression: 'neutral', label: 'netral' },
  { index: 5, source: 'Sadness', expression: 'sad', label: 'sedih' },
  { index: 6, source: 'Surprise', expression: 'surprise', label: 'terkejut' },
]

/** Urutan tampilan menurut BRD. */
export const DISPLAY_ORDER = ['neutral', 'happy', 'sad', 'angry', 'disgust', 'fear', 'surprise']

export const LABEL_OF = Object.fromEntries(MODEL_CLASSES.map((c) => [c.expression, c.label]))

/** Peluang per indeks model -> { enum: peluang }. */
export function scoresByExpression(probabilities) {
  if (probabilities.length !== MODEL_CLASSES.length) throw new Error(`Keluaran model harus ${MODEL_CLASSES.length} kelas`)
  return Object.fromEntries(MODEL_CLASSES.map((c) => [c.expression, probabilities[c.index]]))
}

/** Label dengan peluang tertinggi: { expression, score }. */
export function topExpression(scores) {
  const [expression, score] = Object.entries(scores).reduce((best, entry) => (entry[1] > best[1] ? entry : best))
  return { expression, score }
}
