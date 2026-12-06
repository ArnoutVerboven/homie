/**
 * Demo-mode "model": walks the symptom's playbook one step per call, so the whole flow (3D
 * focus, vetted steps, conclusion) works without a backend. Also the offline fallback.
 */
import { PLAYBOOKS } from '@/domain/playbooks'
import { vetStep } from '@/domain/safety'
import type { Competence, DiagnosisStep, Symptom } from '@/domain/model'
import type { Transport } from './agent'
import type { ContentBlock } from './protocol'

export function mockTransport(symptom: Symptom, competence: Competence = 'BA1', focusIds: string[] = []): Transport {
  return async (req, onChunk) => {
    const turn = req.messages.filter((m) => m.role === 'assistant').length
    const pb = PLAYBOOKS[symptom]
    const steps = pb?.steps ?? []
    await new Promise((r) => setTimeout(r, 250))
    const content: ContentBlock[] = []
    const verdicts: Record<string, ReturnType<typeof vetStep>> = {}
    if (turn === 0) {
      const text = pb ? `Let's work through this like an electrician would. Goal: ${pb.goal}` : 'Let’s narrow this down.'
      onChunk({ type: 'text', text })
      content.push({ type: 'text', text })
      if (focusIds.length) content.push({ type: 'tool_use', id: 'focus', name: 'focus_view', input: { ids: focusIds, caption: 'Reported here' } })
    }
    const draft = steps[turn]
    if (draft) {
      const step: DiagnosisStep = { id: `s${turn}`, targetIds: focusIds, hazards: [], isolateFirst: false, ...draft }
      const id = `step-${turn}`
      verdicts[id] = vetStep(step, competence)
      const { id: _omit, ...input } = step
      content.push({ type: 'tool_use', id, name: 'propose_step', input })
    } else {
      content.push({
        type: 'tool_use',
        id: 'end',
        name: 'conclude',
        input: {
          cause: 'Demo: follow-up needed',
          confidence: 0.4,
          resolution: 'electrician',
          summary: 'The demo playbook is finished. With AI enabled, the agent adapts every step to your answers and your site.',
          partsNeeded: [],
          handover: `Symptom ${symptom}. Steps 1-${steps.length} of the standard playbook done by the owner.`,
        },
      })
    }
    return { content, stopReason: 'tool_use', verdicts, model: 'demo-playbook' }
  }
}
