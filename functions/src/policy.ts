/** Pure request/limit/safety checks for the functions (unit-tested, no Firebase imports). */
import { z } from 'zod'
import { Competence, DiagnosisStep } from '../../src/domain/model'
import { vetStep, type StepVerdict } from '../../src/domain/safety'

export const LIMITS = {
  maxMessages: 160,
  maxRequestBytes: 1_500_000,
  stepsPerDiagnosis: 60,
  stepsPerUserPerDay: 400,
  extractionsPerSitePerDay: 80,
  stepTimeoutSeconds: 120,
} as const

const Id = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/)

export const DiagnoseStepRequestSchema = z.object({
  siteId: Id,
  faultId: Id,
  diagnosisId: Id,
  messages: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.array(z.object({ type: z.string() }).loose()).min(1),
      }),
    )
    .min(1)
    .max(LIMITS.maxMessages),
})

export function requestProblem(raw: unknown): string | null {
  const size = JSON.stringify(raw ?? null).length
  if (size > LIMITS.maxRequestBytes) return `Request too large (${size} bytes)`
  const r = DiagnoseStepRequestSchema.safeParse(raw)
  if (!r.success) return r.error.issues[0]?.message ?? 'invalid request'
  if (r.data.messages[0]?.role !== 'user') return 'Conversation must start with the user'
  return null
}

/** Only an admin-verified competence counts; anything else is treated as a homeowner. */
export function effectiveCompetence(profile: { competence?: unknown; competenceVerified?: unknown } | undefined): Competence {
  const c = Competence.safeParse(profile?.competence)
  if (!c.success) return 'BA1'
  return c.data === 'BA1' || profile?.competenceVerified === true ? c.data : 'BA1'
}

type Block = { type: string; id?: string; name?: string; input?: unknown }

/** Server-side safety verdicts for every propose_step in a model response. */
export function verdictsFor(content: Block[], competence: Competence): Record<string, StepVerdict> {
  const out: Record<string, StepVerdict> = {}
  for (const b of content) {
    if (b.type !== 'tool_use' || b.name !== 'propose_step' || !b.id) continue
    const parsed = DiagnosisStep.safeParse({ id: b.id, targetIds: [], hazards: [], ...(b.input as object) })
    if (parsed.success) out[b.id] = vetStep(parsed.data, competence)
  }
  return out
}
