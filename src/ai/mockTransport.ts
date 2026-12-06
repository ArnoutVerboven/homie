/**
 * Demo-mode "model": walks the symptom's playbook one step per call, so the whole flow (3D
 * focus, vetted steps, conclusion) works without a backend. Also the offline fallback.
 */
import { PLAYBOOKS } from '@/domain/playbooks'
import { vetStep } from '@/domain/safety'
import type { Competence, DiagnosisStep, Symptom } from '@/domain/model'
import type { Transport } from './agent'
import type { Part } from './protocol'

export function mockTransport(symptom: Symptom, competence: Competence = 'BA1', focusIds: string[] = []): Transport {
  return async (req, onChunk) => {
    const turn = req.contents.filter((m) => m.role === 'model').length
    const pb = PLAYBOOKS[symptom]
    const steps = pb?.steps ?? []
    await new Promise((r) => setTimeout(r, 250))
    const parts: Part[] = []
    const verdicts: Record<string, ReturnType<typeof vetStep>> = {}
    if (turn === 0) {
      const text = pb ? `Let's work through this like an electrician would. Goal: ${pb.goal}` : 'Let’s narrow this down.'
      onChunk({ type: 'text', text })
      parts.push({ text })
      if (focusIds.length) parts.push({ functionCall: { name: 'focus_view', args: { ids: focusIds, caption: 'Reported here' } } })
    }
    const draft = steps[turn]
    if (draft) {
      const step: DiagnosisStep = { id: `s${turn}`, targetIds: focusIds, hazards: [], isolateFirst: false, ...draft }
      verdicts[String(parts.length)] = vetStep(step, competence)
      const { id: _omit, ...args } = step
      parts.push({ functionCall: { name: 'propose_step', args } })
    } else {
      parts.push({
        functionCall: {
          name: 'conclude',
          args: {
          cause: 'Demo: follow-up needed',
          confidence: 0.4,
          resolution: 'electrician',
          summary: 'The demo playbook is finished. With AI enabled, the agent adapts every step to your answers and your site.',
          partsNeeded: [],
          handover: `Symptom ${symptom}. Steps 1-${steps.length} of the standard playbook done by the owner.`,
          },
        },
      })
    }
    return { content: { role: 'model', parts }, verdicts, model: 'demo-playbook', usage: { inTokens: 0, outTokens: 0, costEur: 0 } }
  }
}
