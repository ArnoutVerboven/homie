/**
 * Model choice, as in Moe's Garden: a cheap default and a stronger option, switchable in the
 * diagnosis panel. The server only accepts ids from this list (or aiConfig/global.models).
 * Fallbacks are tried when Vertex reports a model as unknown in the project's location.
 */
export interface ModelOption {
  id: string
  label: string
  hint: string
  fallbacks?: string[]
}

export const MODELS: ModelOption[] = [
  { id: 'gemini-3.5-flash-lite', label: 'Quick', hint: 'Cheap and fast; fine for most faults' },
  { id: 'gemini-3.5-pro', label: 'Thorough', hint: 'Slower, better at tricky faults', fallbacks: ['gemini-3.6-flash', 'gemini-3.5-flash'] },
]

export const DEFAULT_MODEL = MODELS[0]!.id

/** Estimated EUR per million tokens; override in aiConfig/global.prices. Check the Vertex price list. */
export const DEFAULT_PRICES: Record<string, { in: number; out: number }> = {
  'gemini-3.5-flash-lite': { in: 0.25, out: 1.5 },
  'gemini-3.5-flash': { in: 0.5, out: 3.5 },
  'gemini-3.6-flash': { in: 0.5, out: 3.5 },
  'gemini-3.5-pro': { in: 2.5, out: 15 },
}
