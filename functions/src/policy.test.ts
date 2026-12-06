import { effectiveCompetence, requestProblem, verdictsFor } from './policy'
import { TOOL_DECLARATIONS, ToolInputs } from '../../src/ai/tools'

const ok = { siteId: 's1', faultId: 'f1', diagnosisId: 'd1', messages: [{ role: 'user', content: [{ type: 'text', text: 'hi' }] }] }

describe('requestProblem', () => {
  it('accepts a minimal request', () => expect(requestProblem(ok)).toBeNull())
  it('rejects path-like ids', () => expect(requestProblem({ ...ok, siteId: '../x' })).not.toBeNull())
  it('rejects a conversation starting with the assistant', () =>
    expect(requestProblem({ ...ok, messages: [{ role: 'assistant', content: [{ type: 'text', text: 'x' }] }] })).not.toBeNull())
})

describe('effectiveCompetence', () => {
  it('ignores an unverified self-declared electrician', () => expect(effectiveCompetence({ competence: 'BA5' })).toBe('BA1'))
  it('honours a verified one', () => expect(effectiveCompetence({ competence: 'BA5', competenceVerified: true })).toBe('BA5'))
  it('defaults to homeowner', () => expect(effectiveCompetence(undefined)).toBe('BA1'))
})

describe('verdictsFor', () => {
  it('blocks a live measurement for a homeowner whatever the model claimed', () => {
    const v = verdictsFor(
      [{ type: 'tool_use', id: 't1', name: 'propose_step', input: { kind: 'measure', title: 'V', instructions: 'measure', hazards: ['live_measurement'], requires: 'BA1' } }],
      'BA1',
    )
    expect(v.t1?.allowed).toBe(false)
  })
})

describe('tool declarations', () => {
  it('declares exactly the tools the browser can run', () => {
    expect(TOOL_DECLARATIONS.map((t) => t.name).sort()).toEqual(Object.keys(ToolInputs).sort())
  })
})
