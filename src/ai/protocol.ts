/**
 * Browser ↔ functions contract for the diagnosis agent (docs/ai.md §2), in Gemini's content
 * shape. The browser keeps model content exactly as returned (thought signatures included) and
 * sends it back unchanged, which Gemini 3 requires for function calls.
 */
import type { StepVerdict } from '../domain/safety'
import type { Fault, Site } from '../domain/model'

export interface FunctionCall {
  id?: string
  name: string
  args?: Record<string, unknown>
}

export interface FunctionResponse {
  id?: string
  name: string
  response: Record<string, unknown>
}

export interface Part {
  text?: string
  thought?: boolean
  thoughtSignature?: string
  functionCall?: FunctionCall
  functionResponse?: FunctionResponse
  inlineData?: { mimeType: string; data: string }
}

export interface Content {
  role: 'user' | 'model'
  parts: Part[]
}

export type DiagnoseStepRequest = {
  diagnosisId: string
  /**
   * The twin and the fault travel with every step (ADR-008): the twin lives in the browser, so
   * the AI works before anything is synced. Both only feed the prompt; the safety policy never
   * depends on them.
   */
  site: Site
  fault: Fault
  /** Model id from MODELS; the first step fixes it for the whole diagnosis. */
  model: string
  contents: Content[]
}

export type DiagnoseStepChunk = { type: 'text' | 'thinking'; text: string }

export type DiagnoseStepResult = {
  content: Content
  /** Server-side safety verdict per propose_step call, keyed by the part's index in content.parts. */
  verdicts: Record<string, StepVerdict>
  model: string
  finishReason?: string
  usage: { inTokens: number; outTokens: number; costEur: number }
}

/** Kinds of evidence the onboarding flow uploads to Storage and `extractEvidence` reads. */
export type EvidenceKind =
  | 'keuring_report'
  | 'single_line_diagram'
  | 'floor_plan'
  | 'panel_photo'
  | 'point_photo'
  | 'room_scan'
