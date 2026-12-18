import { createContext, useContext } from 'react'
import { flushFaceObservations } from '../hooks/useFaceObservation'
import { endSession, getSession, sendTurn } from '../services/sessions'
import { getClientAudio, transcribeAudio } from '../services/speech'

/** Panggilan API yang dipakai ruang simulasi. Ruang latihan pengantar menggantinya dengan versi skrip. */
export const realSimulationApi = { getSession, sendTurn, endSession, getClientAudio, transcribeAudio, flushFaceObservations }

export const SimulationApiContext = createContext(realSimulationApi)
export const useSimulationApi = () => useContext(SimulationApiContext)
