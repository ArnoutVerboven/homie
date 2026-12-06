/**
 * Homie backend, Cloud Functions 2nd gen in europe-west1 (docs/ai.md):
 *
 * - diagnoseStep     one streamed step of the diagnosis agent (Gemini on Vertex AI). Adds the
 *                    system prompt, the twin and the tools; returns server-side safety verdicts;
 *                    records cost against the monthly budget; writes an audit record per step.
 * - extractEvidence  Firestore trigger: an uploaded document/photo → structured twin fragment.
 * - budgetGuard      the hard cap (ADR-011): project budget alert → AI off at 90 %, billing
 *                    unlinked at 100 %.
 *
 * Access is Moe's Garden's: `allowlist/{email}` (or `aiConfig/global.allAccounts`), the admin
 * switch `aiConfig/global.enabled` and a monthly budget `aiConfig/global.budgetEur`.
 * The tools run in the browser (src/ai/agent.ts).
 */
import { initializeApp } from 'firebase-admin/app'
import { FieldValue, getFirestore, Timestamp } from 'firebase-admin/firestore'
import { getStorage } from 'firebase-admin/storage'
import { getAuth } from 'firebase-admin/auth'
import { HttpsError, onCall, type CallableRequest } from 'firebase-functions/v2/https'
import { onDocumentCreated } from 'firebase-functions/v2/firestore'
import { onMessagePublished } from 'firebase-functions/v2/pubsub'
import { setGlobalOptions } from 'firebase-functions/v2'
import { defineBoolean, defineString } from 'firebase-functions/params'
import { logger } from 'firebase-functions'
import { GoogleGenAI } from '@google/genai'
import { z } from 'zod'
import { DIAGNOSIS_SYSTEM, EXTRACTION_SYSTEM, siteContext } from './prompt'
import {
  LIMITS,
  budgetAction,
  costEur,
  denyReason,
  effectiveCompetence,
  isUnknownModel,
  mergeParts,
  pickModel,
  requestProblem,
  verdictsFor,
  type BudgetAlert,
  type GlobalConfig,
} from './policy'
import { TOOL_DECLARATIONS } from '../../src/ai/tools'
import { MODELS } from '../../src/ai/models'
import { isEmergency } from '../../src/domain/safety'
import { Extraction } from '../../src/domain/extraction'
import type { DiagnoseStepChunk, DiagnoseStepRequest, DiagnoseStepResult, Part } from '../../src/ai/protocol'

initializeApp()
const db = getFirestore()

const SERVICE_ACCOUNT = defineString('FUNCTIONS_SERVICE_ACCOUNT', { default: 'homie-functions@' })
const VERTEX_LOCATION = defineString('VERTEX_LOCATION', { default: 'global' })
const ENFORCE_APP_CHECK = defineBoolean('ENFORCE_APP_CHECK', { default: false })

// Few instances, few requests each: bounds how much can be in flight when a limit trips.
setGlobalOptions({ region: 'europe-west1', serviceAccount: SERVICE_ACCOUNT, maxInstances: 2, concurrency: 10 })

const project = () => process.env.GCLOUD_PROJECT ?? process.env.GOOGLE_CLOUD_PROJECT ?? ''
let genai: GoogleGenAI | null = null
const ai = () => (genai ??= new GoogleGenAI({ vertexai: true, project: project(), location: VERTEX_LOCATION.value() }))

const day = () => new Date().toISOString().slice(0, 10)
const month = () => new Date().toISOString().slice(0, 7)

type Caller = { uid: string; email: string; cfg: GlobalConfig; spentEur: number }

/** Signed in, allow-listed (or allAccounts), AI on and under budget. */
async function caller(req: CallableRequest<unknown>): Promise<Caller> {
  const uid = req.auth?.uid
  const email = req.auth?.token.email?.toLowerCase()
  if (!uid || !email) throw new HttpsError('unauthenticated', 'Sign in first.')
  const [allow, cfgSnap, spend] = await Promise.all([db.doc(`allowlist/${email}`).get(), db.doc('aiConfig/global').get(), db.doc(`aiSpend/${month()}`).get()])
  const cfg = (cfgSnap.data() ?? {}) as GlobalConfig
  const spentEur = Number(spend.get('costEur') ?? 0)
  const deny = denyReason(allow.exists, cfg, spentEur)
  if (deny) throw new HttpsError('permission-denied', deny)
  return { uid, email, cfg, spentEur }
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

/** Adds to the month's spend; switches AI off for everyone once the budget is reached. */
async function recordCost(cfg: GlobalConfig, spentEur: number, eur: number) {
  if (!eur) return
  await db.doc(`aiSpend/${month()}`).set({ costEur: FieldValue.increment(eur), updatedAt: Timestamp.now() }, { merge: true })
  const budget = cfg.budgetEur ?? 10
  if (spentEur + eur >= budget) {
    logger.warn('AI budget reached, switching AI off', { budget })
    await db.doc('aiConfig/global').set({ enabled: false, disabledReason: `Monthly budget of €${budget} reached (${month()})` }, { merge: true })
  }
}

export const diagnoseStep = onCall<DiagnoseStepRequest, Promise<DiagnoseStepResult>, DiagnoseStepChunk>(
  { timeoutSeconds: LIMITS.stepTimeoutSeconds + 15, memory: '512MiB', enforceAppCheck: ENFORCE_APP_CHECK },
  async (request, response) => {
    const c = await caller(request)
    const problem = requestProblem(request.data)
    if (problem) throw new HttpsError('invalid-argument', problem)
    const req = request.data
    if (isEmergency(req.fault.symptom)) throw new HttpsError('failed-precondition', 'Emergency symptoms are not diagnosed remotely')

    // Audit docs are keyed by uid so one user can never append to another's diagnosis.
    const diagRef = db.doc(`diagnoses/${c.uid}_${req.diagnosisId}`)
    const steps = ((await diagRef.get()).get('steps') as number | undefined) ?? 0
    if (steps >= LIMITS.stepsPerDiagnosis) throw new HttpsError('resource-exhausted', 'This diagnosis is too long; start a new one or call an electrician')
    await charge(`steps_${c.uid}`, LIMITS.stepsPerUserPerDay)

    const competence = effectiveCompetence((await db.doc(`users/${c.uid}`).get()).data())
    const picked = pickModel(req.model, c.cfg)
    const candidates = [picked.id, ...(picked.fallbacks ?? [])]

    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), LIMITS.stepTimeoutSeconds * 1000)
    let parts: Part[] = []
    let inTokens = 0
    let outTokens = 0
    let finishReason: string | undefined
    let used = picked.id
    try {
      for (const model of candidates) {
        try {
          used = model
          const stream = await ai().models.generateContentStream({
            model,
            contents: req.contents,
            config: {
              systemInstruction: `${DIAGNOSIS_SYSTEM}\n\n${siteContext(req.site, req.fault, competence)}`,
              tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
              thinkingConfig: { includeThoughts: true },
              maxOutputTokens: LIMITS.maxOutputTokens,
              temperature: 0.4,
              abortSignal: abort.signal,
            },
          })
          for await (const chunk of stream) {
            const incoming = (chunk.candidates?.[0]?.content?.parts ?? []) as Part[]
            parts = mergeParts(parts, incoming)
            for (const p of incoming) {
              if (p.text && !p.functionCall) await response?.sendChunk({ type: p.thought ? 'thinking' : 'text', text: p.text })
            }
            finishReason = chunk.candidates?.[0]?.finishReason ?? finishReason
            const u = chunk.usageMetadata
            if (u) {
              inTokens = u.promptTokenCount ?? inTokens
              outTokens = (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) || outTokens
            }
          }
          break
        } catch (e) {
          if (parts.length || !isUnknownModel(e) || model === candidates.at(-1)) throw e
          logger.warn(`model ${model} unavailable, trying the next`, { error: String(e) })
        }
      }
    } catch (e) {
      await recordCost(c.cfg, c.spentEur, costEur(used, inTokens, outTokens, c.cfg)) // tokens used before a failure are billed too
      if (abort.signal.aborted) throw new HttpsError('deadline-exceeded', 'The model took too long; try again')
      logger.error('model step failed', { error: String(e) })
      throw new HttpsError('internal', 'The AI step failed; try again')
    } finally {
      clearTimeout(timer)
    }

    const eur = costEur(used, inTokens, outTokens, c.cfg)
    await recordCost(c.cfg, c.spentEur, eur)
    if (!parts.length) parts = [{ text: 'I lost my train of thought. Could you tell me again what you see?' }]
    const verdicts = verdictsFor(parts, competence)

    // Audit trail: what the user was told, what the policy allowed (docs/safety.md §5).
    await diagRef.set(
      { uid: c.uid, siteId: req.site.id, faultId: req.fault.id, symptom: req.fault.symptom, steps: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp(), competence },
      { merge: true },
    )
    await diagRef.collection('steps').doc(String(steps).padStart(3, '0')).set({
      at: FieldValue.serverTimestamp(),
      model: used,
      finishReason: finishReason ?? null,
      lastUserContent: JSON.stringify(req.contents.at(-1)).slice(0, 20_000),
      parts: JSON.stringify(parts.map(({ thoughtSignature: _s, ...p }) => p)).slice(0, 200_000),
      verdicts,
      usage: { inTokens, outTokens, costEur: eur },
    })

    return { content: { role: 'model', parts }, verdicts, model: used, ...(finishReason ? { finishReason } : {}), usage: { inTokens, outTokens, costEur: eur } }
  },
)

const MEDIA_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
const EXTRACTION_SCHEMA = z.toJSONSchema(Extraction, { target: 'draft-2020-12' })

export const extractEvidence = onDocumentCreated(
  { document: 'sites/{siteId}/evidence/{evidenceId}', timeoutSeconds: 300, memory: '1GiB', concurrency: 1 },
  async (event) => {
    const snap = event.data
    if (!snap) return
    const { storagePath, contentType, kind, uploadedBy } = snap.data() as { storagePath: string; contentType: string; kind: string; uploadedBy?: string }
    try {
      // Only allow-listed accounts spend AI money, also through uploads.
      const email = uploadedBy ? (await getAuth().getUser(uploadedBy)).email?.toLowerCase() : undefined
      const allowListed = !!email && (await db.doc(`allowlist/${email}`).get()).exists
      if (!storagePath?.startsWith(`sites/${event.params.siteId}/evidence/`)) throw new Error('bad storage path')
      if (!MEDIA_TYPES.has(contentType)) throw new Error(`unsupported type ${contentType}`)
      const cfg = ((await db.doc('aiConfig/global').get()).data() ?? {}) as GlobalConfig
      const spentEur = Number((await db.doc(`aiSpend/${month()}`).get()).get('costEur') ?? 0)
      const deny = denyReason(allowListed, cfg, spentEur)
      if (deny) throw new Error(deny)
      await charge('extract', LIMITS.extractionsPerDay)
      const [bytes] = await getStorage().bucket().file(storagePath).download()
      // Reading handwriting and symbols is where the bigger model earns its price.
      const model = pickModel(MODELS[1]!.id, cfg)
      const res = await ai().models.generateContent({
        model: model.id,
        contents: [
          {
            role: 'user',
            parts: [{ inlineData: { mimeType: contentType, data: bytes.toString('base64') } }, { text: `The customer labelled this upload as: ${kind}.` }],
          },
        ],
        config: { systemInstruction: EXTRACTION_SYSTEM, responseMimeType: 'application/json', responseJsonSchema: EXTRACTION_SCHEMA },
      })
      const u = res.usageMetadata
      const eur = costEur(model.id, u?.promptTokenCount ?? 0, (u?.candidatesTokenCount ?? 0) + (u?.thoughtsTokenCount ?? 0), cfg)
      await recordCost(cfg, spentEur, eur)
      const fragment = Extraction.parse(JSON.parse(res.text ?? 'null'))
      await snap.ref.update({ status: 'extracted', fragment, model: model.id, costEur: eur })
    } catch (e) {
      logger.error('extractEvidence failed', e)
      await snap.ref.update({ status: 'failed', error: e instanceof Error ? e.message : String(e) })
    }
  },
)

const BUDGET_TOPIC = 'budget-alerts' // created and wired to the budget by infra/bootstrap

/**
 * The hard cap. Cloud Billing publishes the project's spend to BUDGET_TOPIC several times a
 * day (it lags a few hours). At 90 % AI goes off; at 100 % this unlinks billing from the
 * project, which stops every paid service (the app goes offline) until you raise the budget and
 * link billing again (docs/setup.md, "The app is offline").
 */
export const budgetGuard = onMessagePublished(
  { topic: BUDGET_TOPIC, serviceAccount: defineString('BUDGET_GUARD_SERVICE_ACCOUNT', { default: 'budget-guard@' }), maxInstances: 1, concurrency: 1 },
  async (event) => {
    const msg = event.data.message.json as BudgetAlert
    const action = budgetAction(msg)
    if (action === 'none') return
    const reason = `Project spend ${msg.costAmount} ${msg.currencyCode ?? ''} of budget ${msg.budgetAmount}`
    logger.warn(`budgetGuard: ${action}`, msg)
    await db.doc('aiConfig/global').set({ enabled: false, disabledReason: reason }, { merge: true })
    if (action !== 'billing_off') return
    const tokenRes = await fetch('http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token', {
      headers: { 'Metadata-Flavor': 'Google' },
    })
    const { access_token } = (await tokenRes.json()) as { access_token: string }
    const res = await fetch(`https://cloudbilling.googleapis.com/v1/projects/${project()}/billingInfo`, {
      method: 'PUT',
      headers: { Authorization: `Bearer ${access_token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ billingAccountName: '' }),
    })
    if (!res.ok) throw new Error(`Unlinking billing failed: ${res.status} ${await res.text()}`) // the next alert (a few hours later) tries again
    logger.error('budgetGuard: billing unlinked, every paid service is stopping', { reason })
  },
)
