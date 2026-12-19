import { createContext, useContext } from 'react'
import { flushFaceObservations } from '../hooks/useFaceObservation'
import { endSession, getSession, sendTurn, sendTurnStream } from '../services/sessions'
import { getClientAudio, reportVoiceFailure, transcribeAudio } from '../services/speech'

/** Panggilan API yang dipakai ruang simulasi. Ruang latihan pengantar menggantinya dengan versi skrip (tanpa sendTurnStream: jalur biasa). */
export const realSimulationApi = { getSession, sendTurn, sendTurnStream, endSession, getClientAudio, transcribeAudio, reportVoiceFailure, flushFaceObservations }

export const SimulationApiContext = createContext(realSimulationApi)
export const useSimulationApi = () => useContext(SimulationApiContext)
