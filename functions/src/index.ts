/**
 * Homie backend, Cloud Functions 2nd gen in europe-west1 (docs/ai.md):
 *
 * - diagnoseStep     one streamed step of the diagnosis agent (Claude on Vertex AI). Adds the
 *                    system prompt, the site twin and the tools; returns server-side safety
 *                    verdicts; writes an audit record of every step.
 * - extractEvidence  Firestore trigger: an uploaded document/photo → structured twin fragment.
 *
 * The tools run in the browser (src/ai/agent.ts); these functions never change the twin except
 * through the extraction fragments, which the user confirms before they are merged.
 */
import { initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { HttpsError, onCall } from 'firebase-functions/v2/https'
import { onDocumentCreated } from 'firebase-functions/v2/firestore'
import { setGlobalOptions } from 'firebase-functions/v2'
import { defineBoolean, defineString } from 'firebase-functions/params'
import { logger } from 'firebase-functions'
import { zodOutputFormat } from '@anthropic-ai/sdk/helpers/zod'
import type Anthropic from '@anthropic-ai/sdk'
import { claude, CLAUDE_MODEL } from './claude'
import { DIAGNOSIS_SYSTEM, EXTRACTION_SYSTEM, siteContext } from './prompt'
import { LIMITS, effectiveCompetence, requestProblem, verdictsFor } from './policy'
import { TOOL_DECLARATIONS } from '../../src/ai/tools'
import { Fault, Site } from '../../src/domain/model'
import { isEmergency } from '../../src/domain/safety'
import { Extraction } from '../../src/domain/extraction'
import type { DiagnoseStepChunk, DiagnoseStepRequest, DiagnoseStepResult } from '../../src/ai/protocol'

initializeApp()
const db = getFirestore()

const SERVICE_ACCOUNT = defineString('FUNCTIONS_SERVICE_ACCOUNT', { default: 'homie-functions@' })
const ENFORCE_APP_CHECK = defineBoolean('ENFORCE_APP_CHECK', { default: false })

setGlobalOptions({ region: 'europe-west1', serviceAccount: SERVICE_ACCOUNT, maxInstances: 20 })

const day = () => new Date().toISOString().slice(0, 10)

async function requireMember(siteId: string, uid: string) {
  const snap = await db.doc(`sites/${siteId}`).get()
  const members = (snap.get('members') ?? {}) as Record<string, string>
  if (!snap.exists || !members[uid]) throw new HttpsError('permission-denied', 'Not a member of this site')
  return snap
}

/** Counts a unit against a daily limit in one transaction; throws when exhausted. */
async function charge(key: string, limit: number) {
  const ref = db.doc(`usage/${key}_${day()}`)
  await db.runTransaction(async (tx) => {
    const n = ((await tx.get(ref)).get('n') as number | undefined) ?? 0
    if (n >= limit) throw new HttpsError('resource-exhausted', 'Daily limit reached, try again tomorrow')
    tx.set(ref, { n: n + 1, expireAt: new Date(Date.now() + 3 * 864e5) }, { merge: true })
  })
}

export const diagnoseStep = onCall(
  { timeoutSeconds: LIMITS.stepTimeoutSeconds, memory: '512MiB', enforceAppCheck: ENFORCE_APP_CHECK },
  async (request, response): Promise<DiagnoseStepResult> => {
    const uid = request.auth?.uid
    if (!uid) throw new HttpsError('unauthenticated', 'Sign in first')
    const problem = requestProblem(request.data)
    if (problem) throw new HttpsError('invalid-argument', problem)
    const req = request.data as DiagnoseStepRequest

    const siteSnap = await requireMember(req.siteId, uid)
    const site = Site.parse(siteSnap.get('twin'))
    const faultSnap = await db.doc(`sites/${req.siteId}/faults/${req.faultId}`).get()
    const fault = Fault.parse({ id: faultSnap.id, ...faultSnap.data() })
    if (isEmergency(fault.symptom)) throw new HttpsError('failed-precondition', 'Emergency symptoms are not diagnosed remotely')

    const diagRef = db.doc(`sites/${req.siteId}/diagnoses/${req.diagnosisId}`)
    const steps = ((await diagRef.get()).get('steps') as number | undefined) ?? 0
    if (steps >= LIMITS.stepsPerDiagnosis) throw new HttpsError('resource-exhausted', 'This diagnosis is too long; start a new one or call an electrician')
    await charge(`steps_${uid}`, LIMITS.stepsPerUserPerDay)

    const competence = effectiveCompetence((await db.doc(`users/${uid}`).get()).data())

    const stream = claude().beta.messages.stream({
      model: CLAUDE_MODEL.value(),
      max_tokens: 16000,
      thinking: { type: 'adaptive', display: 'summarized' },
      output_config: { effort: 'high' },
      system: [
        { type: 'text', text: DIAGNOSIS_SYSTEM, cache_control: { type: 'ephemeral' } },
        { type: 'text', text: siteContext(site, fault, competence) },
      ],
      tools: TOOL_DECLARATIONS as Anthropic.Beta.BetaTool[],
      messages: req.messages as Anthropic.Beta.BetaMessageParam[],
    })
    stream.on('text', (text) => void response?.sendChunk({ type: 'text', text } satisfies DiagnoseStepChunk))
    stream.on('thinking', (text) => void response?.sendChunk({ type: 'thinking', text } satisfies DiagnoseStepChunk))
    const msg = await stream.finalMessage()

    if (msg.stop_reason === 'refusal') logger.warn('diagnoseStep refusal', { site: req.siteId, details: msg.stop_details })
    const content = msg.content as unknown as DiagnoseStepResult['content']
    const verdicts = verdictsFor(content as { type: string }[], competence)

    // Audit trail: what the user was told, what the policy allowed. Safety-relevant advice must
    // be reconstructable (docs/safety.md §5).
    await diagRef.set(
      { faultId: req.faultId, uid, steps: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp(), competence },
      { merge: true },
    )
    await diagRef.collection('steps').doc(String(steps).padStart(3, '0')).set({
      at: FieldValue.serverTimestamp(),
      model: msg.model,
      stopReason: msg.stop_reason,
      lastUserMessage: JSON.stringify(req.messages.at(-1)).slice(0, 20_000),
      content: JSON.stringify(content).slice(0, 200_000),
      verdicts,
      usage: msg.usage,
    })

    return { content, stopReason: msg.stop_reason, verdicts, model: msg.model }
  },
)

const MEDIA_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'application/pdf'])

export const extractEvidence = onDocumentCreated(
  { document: 'sites/{siteId}/evidence/{evidenceId}', timeoutSeconds: 300, memory: '1GiB' },
  async (event) => {
    const snap = event.data
    if (!snap) return
    const { storagePath, contentType, kind } = snap.data() as { storagePath: string; contentType: string; kind: string }
    try {
      if (!storagePath?.startsWith(`sites/${event.params.siteId}/evidence/`)) throw new Error('bad storage path')
      if (!MEDIA_TYPES.has(contentType)) throw new Error(`unsupported type ${contentType}`)
      await charge(`extract_${event.params.siteId}`, LIMITS.extractionsPerSitePerDay)
      const [bytes] = await getStorage().bucket().file(storagePath).download()
      const data = bytes.toString('base64')
      const source: Anthropic.MessageParam['content'][number] =
        contentType === 'application/pdf'
          ? { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data } }
          : { type: 'image', source: { type: 'base64', media_type: contentType as 'image/jpeg', data } }
      const res = await claude().messages.parse({
        model: CLAUDE_MODEL.value(),
        max_tokens: 16000,
        output_config: { effort: 'high', format: zodOutputFormat(Extraction) },
        system: EXTRACTION_SYSTEM,
        messages: [{ role: 'user', content: [source, { type: 'text', text: `The customer labelled this upload as: ${kind}.` }] }],
      })
      if (res.stop_reason === 'refusal' || !res.parsed_output) throw new Error(`no extraction (${res.stop_reason})`)
      await snap.ref.update({ status: 'extracted', fragment: res.parsed_output, model: res.model, usage: res.usage })
    } catch (e) {
      logger.error('extractEvidence failed', e)
      await snap.ref.update({ status: 'failed', error: e instanceof Error ? e.message : String(e) })
    }
  },
)
