/**
 * Browser ↔ functions contract for the diagnosis agent (docs/ai.md §2). Message content is the
 * Claude Messages API shape; the browser stores assistant content exactly as returned (thinking
 * blocks included) and sends it back unchanged, which the API requires.
 */
import type { StepVerdict } from '../domain/safety'

export type ContentBlock =
  | { type: 'text'; text: string }
  | { type: 'tool_use'; id: string; name: string; input: unknown }
  | { type: 'tool_result'; tool_use_id: string; content: string; is_error?: boolean }
  | { type: 'image'; source: { type: 'url'; url: string } | { type: 'base64'; media_type: string; data: string } }
  | { type: string; [k: string]: unknown } // thinking, fallback and other blocks: pass through untouched

export type ChatMessage = { role: 'user' | 'assistant'; content: ContentBlock[] }

export type DiagnoseStepRequest = {
  siteId: string
  faultId: string
  diagnosisId: string
  /** Full conversation so far; the function adds the system prompt, site summary and tools. */
  messages: ChatMessage[]
}

export type DiagnoseStepChunk = { type: 'text' | 'thinking'; text: string }

export type DiagnoseStepResult = {
  content: ContentBlock[]
  stopReason: string | null
  /** Server-side safety verdict per propose_step tool_use id: the browser renders these, not its own. */
  verdicts: Record<string, StepVerdict>
  model: string
}

/** Kinds of evidence the onboarding flow uploads to Storage and `extractEvidence` reads. */
export type EvidenceKind =
  | 'keuring_report'
  | 'single_line_diagram'
  | 'floor_plan'
  | 'panel_photo'
  | 'point_photo'
  | 'room_scan'

export type ExtractRequest = { siteId: string; evidenceId: string }
