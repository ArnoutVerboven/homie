/**
 * The diagnosis agent's tools (docs/ai.md §3). Declared here once: the `diagnoseStep` function
 * sends these declarations to the model (a client cannot add tools), and the browser runs them
 * against the twin and the UI. Inputs are validated with zod before anything runs; a bad input
 * goes back to the model as an error response it can recover from.
 */
import { z } from 'zod'
import { DiagnosisStep, Health } from '../domain/model'

export const ToolInputs = {
  get_items: z.object({
    ids: z.array(z.string()).min(1).max(20),
  }),
  what_goes_dead: z.object({
    deviceId: z.string(),
  }),
  focus_view: z.object({
    ids: z.array(z.string()).min(1),
    caption: z.string(),
  }),
  propose_step: DiagnosisStep.omit({ id: true }).extend({
    options: z.array(z.string()).max(6).optional(),
  }),
  set_health: z.object({
    id: z.string(),
    health: Health,
    note: z.string(),
  }),
  conclude: z.object({
    cause: z.string(),
    confidence: z.number().min(0).max(1),
    resolution: z.enum(['resolved', 'diy_repair', 'electrician', 'grid_operator', 'emergency']),
    summary: z.string(),
    partsNeeded: z.array(z.string()),
    handover: z.string(),
  }),
} as const

export type ToolName = keyof typeof ToolInputs
export type ToolInput<N extends ToolName> = z.infer<(typeof ToolInputs)[N]>

/** What the user reports back for a proposed step. */
export const StepOutcome = z.object({
  outcome: z.enum(['done', 'answered', 'unable', 'skipped', 'blocked_by_policy']),
  answer: z.string().optional(),
  reading: z.object({ value: z.number(), unit: z.string() }).optional(),
  photoPath: z.string().optional(),
})
export type StepOutcome = z.infer<typeof StepOutcome>

type ToolDecl = { name: ToolName; description: string; parametersJsonSchema: Record<string, unknown> }

const str = { type: 'string' } as const
const strArr = { type: 'array', items: str } as const

export const TOOL_DECLARATIONS: ToolDecl[] = [
  {
    name: 'get_items',
    description:
      'Read components or circuits of the twin by id: kind, label, room, protection spec, health, attributes, upstream chain (point → breaker → RCD → main) and, for circuits, their points in chain order and recent measurements. Use before reasoning about a specific item.',
    parametersJsonSchema: { type: 'object', properties: { ids: strArr }, required: ['ids'], additionalProperties: false },
  },
  {
    name: 'what_goes_dead',
    description:
      'List everything downstream of a protective device (breaker, RCD, main switch): what loses power when it trips. Use it to interpret "what stopped working" answers.',
    parametersJsonSchema: { type: 'object', properties: { deviceId: str }, required: ['deviceId'], additionalProperties: false },
  },
  {
    name: 'focus_view',
    description: 'Highlight items in the 3D model and move the camera to them, with a one-line caption. Call it whenever you refer the user to a physical place.',
    parametersJsonSchema: {
      type: 'object',
      properties: { ids: strArr, caption: str },
      required: ['ids', 'caption'],
      additionalProperties: false,
    },
  },
  {
    name: 'propose_step',
    description:
      'Show the user ONE next step and wait for the result. Declare every hazard honestly; the app raises the competence level and adds the isolation procedure where needed, and blocks steps beyond the user’s competence (you then get outcome "blocked_by_policy" and should continue with what they can do, or conclude with a hand-over). For kind "question" give 2-6 short options when the answers are predictable.',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['observe', 'question', 'operate', 'measure', 'repair', 'escalate'] },
        title: str,
        instructions: { type: 'string', description: 'Plain language, short sentences, one action.' },
        targetIds: strArr,
        hazards: {
          type: 'array',
          items: { type: 'string', enum: ['opens_panel', 'opens_accessory', 'touches_conductors', 'live_measurement', 'works_at_height'] },
        },
        measurement: {
          type: 'object',
          properties: {
            kind: {
              type: 'string',
              enum: [
                'earth_resistance', 'insulation_resistance', 'rcd_trip_time', 'rcd_trip_current', 'voltage_l_n',
                'voltage_l_pe', 'voltage_n_pe', 'loop_impedance', 'pe_continuity', 'load_current', 'power_draw',
              ],
            },
            instrument: str,
            expected: str,
          },
          required: ['kind', 'instrument', 'expected'],
          additionalProperties: false,
        },
        requires: { type: 'string', enum: ['BA1', 'BA4', 'BA5'] },
        isolateFirst: { type: 'boolean' },
        options: strArr,
      },
      required: ['kind', 'title', 'instructions', 'targetIds', 'hazards', 'requires'],
      additionalProperties: false,
    },
  },
  {
    name: 'set_health',
    description: 'Record what you learned about an item: ok, warning, fault or unknown, with a short note. Shown on the 3D model and kept in the twin.',
    parametersJsonSchema: {
      type: 'object',
      properties: { id: str, health: { type: 'string', enum: ['ok', 'warning', 'fault', 'unknown'] }, note: str },
      required: ['id', 'health', 'note'],
      additionalProperties: false,
    },
  },
  {
    name: 'conclude',
    description:
      'End the diagnosis: most likely cause, confidence 0-1, how it is resolved, parts needed, and a hand-over note an electrician can act on without asking again (symptom, what was tested with results, suspected location).',
    parametersJsonSchema: {
      type: 'object',
      properties: {
        cause: str,
        confidence: { type: 'number' },
        resolution: { type: 'string', enum: ['resolved', 'diy_repair', 'electrician', 'grid_operator', 'emergency'] },
        summary: str,
        partsNeeded: strArr,
        handover: str,
      },
      required: ['cause', 'confidence', 'resolution', 'summary', 'partsNeeded', 'handover'],
      additionalProperties: false,
    },
  },
]
