/** Pure request/limit/safety/budget checks for the functions (unit-tested, no Firebase imports). */
import { z } from 'zod'
import { Competence, DiagnosisStep, Fault, Site } from '../../src/domain/model'
import { vetStep, type StepVerdict } from '../../src/domain/safety'
import { DEFAULT_PRICES, MODELS, type ModelOption } from '../../src/ai/models'
import type { Part } from '../../src/ai/protocol'

export const LIMITS = {
  maxContents: 160,
  maxRequestBytes: 1_500_000,
  stepsPerDiagnosis: 60,
  stepsPerUserPerDay: 400,
  extractionsPerDay: 80,
  stepTimeoutSeconds: 120,
  maxOutputTokens: 8192,
} as const

/** Used until aiConfig/global.budgetEur is set (infra/setup.sh sets it). */
export const DEFAULT_BUDGET_EUR = 10

const Id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)

const PartSchema = z
  .object({
    text: z.string().optional(),
    thought: z.boolean().optional(),
    thoughtSignature: z.string().optional(),
    functionCall: z.object({ id: z.string().optional(), name: z.string(), args: z.record(z.string(), z.unknown()).optional() }).optional(),
    functionResponse: z.object({ id: z.string().optional(), name: z.string(), response: z.record(z.string(), z.unknown()) }).optional(),
  })
  .strict()

export const DiagnoseStepRequestSchema = z.object({
  diagnosisId: Id,
  model: z.string().max(64),
  site: Site,
  fault: Fault,
  contents: z
    .array(z.object({ role: z.enum(['user', 'model']), parts: z.array(PartSchema).min(1) }))
    .min(1)
    .max(LIMITS.maxContents),
})

export function requestProblem(raw: unknown): string | null {
  const size = JSON.stringify(raw ?? null).length
  if (size > LIMITS.maxRequestBytes) return `Request too large (${size} bytes)`
  const r = DiagnoseStepRequestSchema.safeParse(raw)
  if (!r.success) {
    const i = r.error.issues[0]
    return i ? `${i.path.join('.')}: ${i.message}` : 'invalid request'
  }
  if (r.data.contents[0]?.role !== 'user') return 'Conversation must start with the user'
  return null
}

/** Only an admin-verified competence counts; anything else is treated as a homeowner. */
export function effectiveCompetence(profile: { competence?: unknown; competenceVerified?: unknown } | undefined): Competence {
  const c = Competence.safeParse(profile?.competence)
  if (!c.success) return 'BA1'
  return c.data === 'BA1' || profile?.competenceVerified === true ? c.data : 'BA1'
}

/** Server-side safety verdicts for every propose_step call, keyed by part index. */
export function verdictsFor(parts: Part[], competence: Competence): Record<string, StepVerdict> {
  const out: Record<string, StepVerdict> = {}
  parts.forEach((p, i) => {
    if (p.functionCall?.name !== 'propose_step') return
    const parsed = DiagnosisStep.safeParse({ id: `p${i}`, targetIds: [], hazards: [], ...(p.functionCall.args ?? {}) })
    if (parsed.success) out[String(i)] = vetStep(parsed.data, competence)
  })
  return out
}

/** aiConfig/global: the admin's switch, budget and model list (same shape as Moe's Garden). */
export interface GlobalConfig {
  enabled?: boolean
  budgetEur?: number
  /** AI for every signed-in account, not only allow-listed ones. */
  allAccounts?: boolean
  models?: ModelOption[]
  /** EUR per million tokens, by model id. */
  prices?: Record<string, { in: number; out: number }>
}

export function costEur(model: string, inTokens: number, outTokens: number, cfg: GlobalConfig = {}): number {
  const p = cfg.prices?.[model] ?? DEFAULT_PRICES[model] ?? { in: 3, out: 18 }
  return (inTokens * p.in + outTokens * p.out) / 1_000_000
}

export function pickModel(id: string, cfg: GlobalConfig): ModelOption {
  const models = cfg.models?.length ? cfg.models : MODELS
  return models.find((m) => m.id === id) ?? models[0]!
}

/** Null when the caller may use AI now, else a user-facing reason. */
export function denyReason(allowListed: boolean, cfg: GlobalConfig, spentEur: number): string | null {
  if (cfg.enabled === false) return 'AI is switched off by the admin.'
  if (spentEur >= (cfg.budgetEur ?? DEFAULT_BUDGET_EUR)) return 'The monthly AI budget is used up.'
  if (!allowListed && cfg.allAccounts !== true) return 'This account is not on the allowlist yet.'
  return null
}

export function isUnknownModel(e: unknown): boolean {
  const s = e instanceof Error ? e.message : String(e)
  return /\b404\b|NOT_FOUND|not found|is not supported/i.test(s)
}

/**
 * Merge streamed Gemini chunks into one model content, keeping every thought signature on the
 * part it belongs to (Gemini 3 needs them back with function calls).
 */
export function mergeParts(parts: Part[], incoming: Part[]): Part[] {
  const out = [...parts]
  for (const p of incoming) {
    const last = out[out.length - 1]
    const isText = p.text !== undefined && !p.functionCall
    const lastIsText = last && last.text !== undefined && !last.functionCall
    if (isText && lastIsText && !!last.thought === !!p.thought && !last.thoughtSignature) {
      out[out.length - 1] = { ...last, text: (last.text ?? '') + (p.text ?? ''), ...(p.thoughtSignature ? { thoughtSignature: p.thoughtSignature } : {}) }
    } else out.push({ ...p })
  }
  return out
}

/** A Cloud Billing budget notification (Pub/Sub message body). */
export interface BudgetAlert {
  costAmount?: number
  budgetAmount?: number
  currencyCode?: string
}

/**
 * The hard cap (ADR-011). At 90 % of the project budget AI goes off; at 100 % billing is
 * unlinked from the project, which stops every paid service. To come back, raise the budget
 * first (infra/setup.sh with BUDGET_EUR=…), then link billing again: the next alert compares
 * against the new amount.
 */
export function budgetAction(msg: BudgetAlert): 'none' | 'ai_off' | 'billing_off' {
  const cost = Number(msg.costAmount)
  const budget = Number(msg.budgetAmount)
  if (!Number.isFinite(cost) || !Number.isFinite(budget) || budget <= 0) return 'none'
  if (cost >= budget) return 'billing_off'
  if (cost >= 0.9 * budget) return 'ai_off'
  return 'none'
}
