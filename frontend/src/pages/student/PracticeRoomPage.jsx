import { useState } from 'react'
import { SimulationApiContext } from '../../context/SimulationApiContext'
import { practiceApi, PRACTICE_SESSION_ID, resetPractice } from '../../services/practiceApi'
import { SimulationSession } from './SimulationPage'

/** Ruang simulasi untuk onboarding: klien berskrip, tanpa backend. Selalu mulai dari percakapan kosong. */
export default function PracticeRoomPage({ user }) {
  useState(resetPractice) // sekali saat dibuka; render ulang tidak boleh menghapus percakapan yang berjalan
  return (
    <SimulationApiContext.Provider value={practiceApi}>
      <SimulationSession sessionId={PRACTICE_SESSION_ID} user={user} practice />
    </SimulationApiContext.Provider>
  )
}
