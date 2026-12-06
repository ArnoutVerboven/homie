import { budgetAction, costEur, denyReason, effectiveCompetence, mergeParts, pickModel, requestProblem, verdictsFor } from './policy'
import { TOOL_DECLARATIONS, ToolInputs } from '../../src/ai/tools'
import { SAMPLE_SITE } from '../../src/domain/sampleSite'

const fault = { id: 'f1', siteId: SAMPLE_SITE.id, symptom: 'rcd_trips', description: '', componentIds: [], photoIds: [], status: 'open', createdAt: '2026-12-01T00:00:00Z' }
const ok = { diagnosisId: 'd1', model: 'gemini-3.5-flash-lite', site: SAMPLE_SITE, fault, contents: [{ role: 'user', parts: [{ text: 'hi' }] }] }

describe('requestProblem', () => {
  it('accepts a minimal request', () => expect(requestProblem(ok)).toBeNull())
  it('rejects path-like ids', () => expect(requestProblem({ ...ok, diagnosisId: '../x' })).not.toBeNull())
  it('rejects a conversation starting with the model', () =>
    expect(requestProblem({ ...ok, contents: [{ role: 'model', parts: [{ text: 'x' }] }] })).not.toBeNull())
  it('rejects client-supplied inline data (no uploads through the agent)', () =>
    expect(requestProblem({ ...ok, contents: [{ role: 'user', parts: [{ inlineData: { mimeType: 'x', data: 'y' } }] }] })).not.toBeNull())
})

describe('effectiveCompetence', () => {
  it('ignores an unverified self-declared electrician', () => expect(effectiveCompetence({ competence: 'BA5' })).toBe('BA1'))
  it('honours a verified one', () => expect(effectiveCompetence({ competence: 'BA5', competenceVerified: true })).toBe('BA5'))
  it('defaults to homeowner', () => expect(effectiveCompetence(undefined)).toBe('BA1'))
})

describe('verdictsFor', () => {
  it('blocks a live measurement for a homeowner whatever the model claimed', () => {
    const v = verdictsFor(
      [
        { text: 'Let us measure.' },
        { functionCall: { name: 'propose_step', args: { kind: 'measure', title: 'V', instructions: 'measure', hazards: ['live_measurement'], requires: 'BA1' } } },
      ],
      'BA1',
    )
    expect(v['1']?.allowed).toBe(false)
    expect(v['0']).toBeUndefined()
  })
})

describe('budget and models', () => {
  it('denies when switched off, over budget or not allow-listed', () => {
    expect(denyReason(true, { enabled: false }, 0)).not.toBeNull()
    expect(denyReason(true, { budgetEur: 5 }, 5)).not.toBeNull()
    expect(denyReason(false, {}, 0)).not.toBeNull()
    expect(denyReason(false, { allAccounts: true }, 0)).toBeNull()
    expect(denyReason(true, {}, 0)).toBeNull()
  })
  it('falls back to the first model for an unknown id', () => expect(pickModel('nope', {}).id).toBe('gemini-3.5-flash-lite'))
  it('prices tokens per million', () => expect(costEur('gemini-3.5-flash-lite', 1_000_000, 0)).toBeCloseTo(0.25))
})

describe('mergeParts', () => {
  it('joins streamed text and keeps the signature on the function call', () => {
    const p = mergeParts(mergeParts([], [{ text: 'a' }]), [{ text: 'b' }, { functionCall: { name: 'x' }, thoughtSignature: 'sig' }])
    expect(p).toEqual([{ text: 'ab' }, { functionCall: { name: 'x' }, thoughtSignature: 'sig' }])
  })
})

describe('tool declarations', () => {
  it('declares exactly the tools the browser can run', () => {
    expect(TOOL_DECLARATIONS.map((t) => t.name).sort()).toEqual(Object.keys(ToolInputs).sort())
  })
})

describe('budgetAction (hard cap)', () => {
  it('does nothing below 90 %', () => expect(budgetAction({ costAmount: 10, budgetAmount: 25 })).toBe('none'))
  it('switches AI off from 90 %', () => expect(budgetAction({ costAmount: 22.5, budgetAmount: 25 })).toBe('ai_off'))
  it('cuts billing at 100 %', () => expect(budgetAction({ costAmount: 25.01, budgetAmount: 25 })).toBe('billing_off'))
  it('ignores malformed messages', () => {
    expect(budgetAction({})).toBe('none')
    expect(budgetAction({ costAmount: 5, budgetAmount: 0 })).toBe('none')
  })
})
