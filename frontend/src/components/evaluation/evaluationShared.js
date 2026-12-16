import { createContext } from 'react'
import { MINA_CODES } from '../../utils/mitiCodes'

export const SHORT_SESSION_S = 300

export const LIMITED_SESSION_S = 600

export const PROCESSES = {
  engaging: { name: 'Engaging', icon: 'handshake', info: 'Membangun hubungan' },
  focusing: { name: 'Focusing', icon: 'center_focus_strong', info: 'Menentukan arah bersama' },
  evoking: { name: 'Evoking', icon: 'emoji_objects', info: 'Menggali alasan berubah' },
  planning: { name: 'Planning', icon: 'checklist', info: 'Menyusun langkah' },
}

export const num = (v) => v.toLocaleString('id-ID', { maximumFractionDigits: 2 })

// Tanpa pembulatan: 4 menit 55 detik tidak boleh terbaca "5 menit" di dekat batas penilaian.
export const minutes = (s) => {
  if (s == null) return '-'
  if (s < 60) return `${s} detik`
  return s % 60 ? `${Math.floor(s / 60)} menit ${s % 60} detik` : `${s / 60} menit`
}

// Peta { turn_no: 'K04' | 'C04' } sesi ini, sama dengan label di detail riwayat.
export const TurnLabels = createContext({})

// Warna tema saja; merah muda hanya menandai perilaku yang tidak sejalan dengan MI.
export const codeChip = (code) => (MINA_CODES.includes(code) ? 'bg-rose-100 text-rose-800' : 'bg-brand-soft text-brand')
