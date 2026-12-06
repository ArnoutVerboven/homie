/**
 * The diagnosis loop, in the browser (docs/ai.md §2): model step (server) → run tool calls here
 * against the twin and the UI → send results → repeat, until the model concludes.
 *
 * Why the loop is client-side: the most important tool, propose_step, waits for a human to go
 * to the panel and come back with a result, which can take minutes. A server loop would hold a
 * function open for that long; here the server only runs bounded model steps.
 */
import { downstream, indexSite, upstream } from '@/domain/topology'
import type { Fault, Health, Site } from '@/domain/model'
import type { StepVerdict } from '@/domain/safety'
import { ToolInputs, type StepOutcome, type ToolInput, type ToolName } from './tools'
import type { ChatMessage, ContentBlock, DiagnoseStepChunk, DiagnoseStepRequest, DiagnoseStepResult } from './protocol'

export type Transport = (req: DiagnoseStepRequest, onChunk: (c: DiagnoseStepChunk) => void) => Promise<DiagnoseStepResult>

/** What the loop needs from the app (store + UI). */
export type AgentHost = {
  site: () => Site
  focus: (ids: string[], caption: string) => void
  setHealth: (id: string, health: Health, note: string) => void
  /** Shows the vetted step and resolves when the user reports back. */
  presentStep: (verdict: StepVerdict, options?: string[]) => Promise<StepOutcome>
  onText: (text: string) => void
  onConclusion: (c: ToolInput<'conclude'>) => void
}

export const MAX_STEPS = 40

export function openingMessage(fault: Fault, site: Site): ChatMessage {
  const idx = indexSite(site)
  const where = fault.componentIds
    .map((id) => idx.byId.get(id))
    .filter((c) => !!c)
    .map((c) => `${c.id} (${c.label})`)
    .join(', ')
  return {
    role: 'user',
    content: [
      {
        type: 'text',
        text: [
          `Fault reported: ${fault.symptom}.`,
          `Description: ${fault.description || '(none)'}`,
          where ? `Pinned on: ${where}.` : 'Not pinned on a specific item.',
          'Guide me step by step.',
        ].join('\n'),
      },
    ],
  }
}

export function runTool(host: AgentHost, name: ToolName, input: unknown): Promise<string> | string {
  const parsed = ToolInputs[name].safeParse(input)
  if (!parsed.success) {
    return JSON.stringify({ error: 'invalid_input', hint: parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ') })
  }
  const site = host.site()
  const idx = indexSite(site)
  switch (name) {
    case 'get_items': {
      const { ids } = parsed.data as ToolInput<'get_items'>
      return JSON.stringify(
        ids.map((id) => {
          const c = idx.byId.get(id)
          if (c) return { ...c, upstream: upstream(site, id, idx).slice(1).map((u) => u.id), measurements: site.measurements.filter((m) => m.targetId === id) }
          const k = idx.circuitById.get(id)
          if (k) return { ...k, measurements: site.measurements.filter((m) => m.targetId === id) }
          return { id, error: 'not_found', hint: 'Use ids from the site summary.' }
        }),
      )
    }
    case 'what_goes_dead': {
      const { deviceId } = parsed.data as ToolInput<'what_goes_dead'>
      if (!idx.byId.has(deviceId)) return JSON.stringify({ error: 'not_found', hint: 'Pass a breaker, RCD or main switch id.' })
      return JSON.stringify(downstream(site, deviceId, idx).map((c) => ({ id: c.id, kind: c.kind, label: c.label, roomId: c.roomId })))
    }
    case 'focus_view': {
      const { ids, caption } = parsed.data as ToolInput<'focus_view'>
      host.focus(ids, caption)
      return JSON.stringify({ ok: true })
    }
    case 'set_health': {
      const { id, health, note } = parsed.data as ToolInput<'set_health'>
      host.setHealth(id, health, note)
      return JSON.stringify({ ok: true })
    }
    case 'conclude': {
      host.onConclusion(parsed.data as ToolInput<'conclude'>)
      return JSON.stringify({ ok: true })
    }
    case 'propose_step':
      // Handled in runDiagnosis: it needs the server's verdict.
      return JSON.stringify({ error: 'unexpected' })
  }
}

export async function runDiagnosis(opts: {
  transport: Transport
  host: AgentHost
  request: Omit<DiagnoseStepRequest, 'messages'>
  messages: ChatMessage[]
  signal?: AbortSignal
}): Promise<ChatMessage[]> {
  const { transport, host, request, signal } = opts
  const messages = [...opts.messages]
  for (let i = 0; i < MAX_STEPS; i++) {
    if (signal?.aborted) break
    const res = await transport({ ...request, messages }, (c) => c.type === 'text' && host.onText(c.text))
    messages.push({ role: 'assistant', content: res.content })
    if (res.stopReason === 'refusal') {
      host.onText('\n\nI can’t help with this one. If anything smells, sparks or feels warm, switch off the main switch and call an electrician.')
      break
    }
    const calls = res.content.filter((b): b is Extract<ContentBlock, { type: 'tool_use' }> => b.type === 'tool_use')
    if (res.stopReason !== 'tool_use' || calls.length === 0) break
    const results: ContentBlock[] = []
    let concluded = false
    for (const call of calls) {
      const name = call.name as ToolName
      let content: string
      if (!(name in ToolInputs)) {
        content = JSON.stringify({ error: 'unknown_tool' })
      } else if (name === 'propose_step') {
        const verdict = res.verdicts[call.id]
        const parsed = ToolInputs.propose_step.safeParse(call.input)
        if (!verdict || !parsed.success) {
          content = JSON.stringify({ error: 'invalid_step', hint: parsed.success ? 'missing verdict' : parsed.error.message })
        } else if (!verdict.allowed) {
          content = JSON.stringify({ outcome: 'blocked_by_policy', reason: verdict.reason, requires: verdict.step.requires })
          await host.presentStep(verdict) // still shown, as "for your electrician"
        } else {
          content = JSON.stringify(await host.presentStep(verdict, parsed.data.options))
        }
      } else {
        content = await runTool(host, name, call.input)
        if (name === 'conclude') concluded = true
      }
      results.push({ type: 'tool_result', tool_use_id: call.id, content })
    }
    // All results of one assistant turn go back in a single user message.
    messages.push({ role: 'user', content: results })
    if (concluded) break
  }
  return messages
}
