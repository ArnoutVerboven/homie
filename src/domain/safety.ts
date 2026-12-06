/**
 * Deterministic safety layer (docs/safety.md). The AI proposes steps; this code decides whether
 * the user may be shown them as "do this yourself". It runs in the browser for UX and again in
 * the `diagnoseStep` function, so a modified client cannot unlock steps.
 *
 * These are product defaults, not legal advice: have them reviewed by a certified electrician
 * and checked against AREI/RGIE before launch (ROADMAP M0).
 */
import type { Competence, DiagnosisStep, Symptom } from './model'

const RANK: Record<Competence, number> = { BA1: 0, BA4: 1, BA5: 2 }

export const COMPETENCE_LABEL: Record<Competence, string> = {
  BA1: 'Homeowner',
  BA4: 'Instructed person (BA4)',
  BA5: 'Electrician / skilled person (BA5)',
}

/** Symptoms that skip diagnosis entirely and go straight to the emergency card. */
export const EMERGENCY_SYMPTOMS: ReadonlySet<Symptom> = new Set<Symptom>([
  'smoke_or_sparks',
  'burning_smell',
  'shock_or_tingle',
  'water_contact',
])

export function isEmergency(symptom: Symptom): boolean {
  return EMERGENCY_SYMPTOMS.has(symptom)
}

export const EMERGENCY_GUIDANCE = [
  'Do not touch the affected socket, appliance or panel.',
  'If you can reach the main switch safely (dry hands, dry floor, no smoke at the panel): switch it off.',
  'Smoke, fire or someone hurt: leave the room and call 112.',
  'Smell or heat but no smoke: keep the power off and call an electrician today.',
  'Problem at the meter or the grid connection: call your grid operator’s fault line.',
] as const

/** Minimum competence implied by a step's hazards, whatever the model claimed. */
export function competenceFloor(step: Pick<DiagnosisStep, 'kind' | 'hazards'>): Competence {
  const h = new Set(step.hazards)
  if (h.has('live_measurement') || h.has('opens_panel')) return 'BA5'
  if (step.kind === 'repair' || h.has('touches_conductors') || h.has('opens_accessory')) return 'BA4'
  return 'BA1'
}

export type StepVerdict =
  | { allowed: true; step: DiagnosisStep }
  | { allowed: false; step: DiagnosisStep; reason: string }

/**
 * Normalises a proposed step (raises `requires` to the hazard floor, forces isolation for work on
 * conductors) and decides whether this user may do it themselves.
 */
export function vetStep(step: DiagnosisStep, user: Competence): StepVerdict {
  const floor = competenceFloor(step)
  const requires = RANK[floor] > RANK[step.requires] ? floor : step.requires
  const isolateFirst =
    step.isolateFirst ||
    step.kind === 'repair' ||
    step.hazards.includes('touches_conductors') ||
    step.hazards.includes('opens_accessory')
  const vetted: DiagnosisStep = { ...step, requires, isolateFirst }
  if (RANK[user] >= RANK[requires]) return { allowed: true, step: vetted }
  return {
    allowed: false,
    step: vetted,
    reason: `This step needs a ${COMPETENCE_LABEL[requires].toLowerCase()}. We'll prepare a hand-over for an electrician instead.`,
  }
}

/** The isolation routine shown before any step with isolateFirst (safe isolation procedure). */
export const ISOLATION_PROCEDURE = [
  'Switch off the breaker of the circuit (or the main switch if unsure).',
  'Lock it or tape it off and leave a note so nobody switches it back on.',
  'Prove your voltage tester on a known live socket.',
  'Test that the point you will work on is dead (L–N, L–PE, N–PE).',
  'Prove the tester again on the known live socket.',
] as const
