import { Site } from './model'
import { SAMPLE_SITE } from './sampleSite'
import { downstream, indexSite, schematicRoute, summarize, upstream, circuitHealth } from './topology'
import { competenceFloor, isEmergency, vetStep } from './safety'
import { PLAYBOOKS } from './playbooks'
import type { DiagnosisStep } from './model'

describe('sample site', () => {
  it('validates against the schema', () => {
    expect(() => Site.parse(SAMPLE_SITE)).not.toThrow()
  })
  it('has unique component ids and every circuit point exists', () => {
    const ids = SAMPLE_SITE.components.map((c) => c.id)
    expect(new Set(ids).size).toBe(ids.length)
    const idx = indexSite(SAMPLE_SITE)
    for (const c of SAMPLE_SITE.circuits) for (const p of c.pointIds) expect(idx.byId.has(p)).toBe(true)
  })
})

describe('topology', () => {
  it('walks a bathroom socket up to the 30 mA RCD and the main switch', () => {
    expect(upstream(SAMPLE_SITE, 'B1.1').map((c) => c.id)).toEqual(['B1.1', 'cb-B1', 'rcd30', 'main', 'panel'])
  })
  it('knows what goes dead when the 30 mA RCD trips', () => {
    const dead = downstream(SAMPLE_SITE, 'rcd30').map((c) => c.id)
    expect(dead).toEqual(expect.arrayContaining(['cb-B1', 'B1.1', 'cb-B2', 'B2.1']))
    expect(dead).not.toContain('A3.1')
  })
  it('draws one schematic leg per point', () => {
    const a3 = SAMPLE_SITE.circuits.find((c) => c.id === 'A3')!
    expect(schematicRoute(SAMPLE_SITE, a3)).toHaveLength(3)
  })
  it('rolls a warning point up to its circuit', () => {
    const a3 = SAMPLE_SITE.circuits.find((c) => c.id === 'A3')!
    expect(circuitHealth(SAMPLE_SITE, a3)).toBe('warning')
  })
  it('summarizes for the model', () => {
    expect(summarize(SAMPLE_SITE)).toContain('A3 Kitchen sockets')
  })
})

const step = (over: Partial<DiagnosisStep>): DiagnosisStep => ({
  id: 's', kind: 'observe', title: 't', instructions: 'i', targetIds: [], hazards: [], requires: 'BA1', isolateFirst: false, ...over,
})

describe('safety', () => {
  it('routes smoke and shocks to the emergency card', () => {
    expect(isEmergency('smoke_or_sparks')).toBe(true)
    expect(isEmergency('rcd_trips')).toBe(false)
  })
  it('raises a live measurement to BA5 even if the model said BA1', () => {
    const v = vetStep(step({ kind: 'measure', hazards: ['live_measurement'], requires: 'BA1' }), 'BA1')
    expect(v.allowed).toBe(false)
    expect(v.step.requires).toBe('BA5')
  })
  it('forces isolation for any repair', () => {
    const v = vetStep(step({ kind: 'repair', hazards: ['opens_accessory', 'touches_conductors'] }), 'BA4')
    expect(v.allowed).toBe(true)
    expect(v.step.isolateFirst).toBe(true)
  })
  it('keeps the panel cover for electricians', () => {
    expect(vetStep(step({ kind: 'observe', hazards: ['opens_panel'] }), 'BA4').allowed).toBe(false)
  })
  it('lets a homeowner flip breakers', () => {
    expect(vetStep(step({ kind: 'operate' }), 'BA1').allowed).toBe(true)
  })
  it('never lets a playbook understate its hazards', () => {
    for (const pb of Object.values(PLAYBOOKS)) {
      for (const d of pb!.steps) {
        const floor = competenceFloor({ kind: d.kind, hazards: d.hazards ?? [] })
        const rank = { BA1: 0, BA4: 1, BA5: 2 }
        expect(rank[d.requires]).toBeGreaterThanOrEqual(rank[floor])
      }
    }
  })
})
