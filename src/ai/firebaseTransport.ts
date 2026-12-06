import { getFunctions, httpsCallable } from 'firebase/functions'
import { firebase, REGION } from '@/services/firebase'
import type { Transport } from './agent'
import type { DiagnoseStepChunk, DiagnoseStepRequest, DiagnoseStepResult } from './protocol'

/** One streamed model step through the `diagnoseStep` callable (Firebase ID + App Check tokens). */
export const firebaseTransport: Transport = async (req, onChunk) => {
  const app = firebase()
  if (!app) throw new Error('Firebase is not configured')
  const call = httpsCallable<DiagnoseStepRequest, DiagnoseStepResult, DiagnoseStepChunk>(
    getFunctions(app, REGION),
    'diagnoseStep',
    { timeout: 120_000 },
  )
  const { stream, data } = await call.stream(req)
  for await (const chunk of stream) onChunk(chunk)
  return data
}
