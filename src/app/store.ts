import { create } from 'zustand'
import { SAMPLE_SITE } from '@/domain/sampleSite'
import type { Competence, Fault, Health, Site, Symptom, Vec3 } from '@/domain/model'
import type { StepVerdict } from '@/domain/safety'
import type { StepOutcome, ToolInput } from '@/ai/tools'

export type Mode = 'twin' | 'report' | 'diagnose' | 'onboard'

export type LogEntry =
  | { kind: 'text'; text: string }
  | { kind: 'step'; verdict: StepVerdict; outcome?: StepOutcome }
  | { kind: 'conclusion'; data: ToolInput<'conclude'> }

type PendingStep = { verdict: StepVerdict; options?: string[]; resolve: (o: StepOutcome) => void }

type State = {
  site: Site
  mode: Mode
  competence: Competence
  selectedId: string | null
  focus: { ids: string[]; caption: string } | null
  hiddenLevels: string[]
  showCircuits: boolean
  faults: Fault[]
  draftPin: (Vec3 & { levelId: string }) | null
  activeFaultId: string | null
  log: LogEntry[]
  pending: PendingStep | null

  setMode: (m: Mode) => void
  setCompetence: (c: Competence) => void
  select: (id: string | null) => void
  setFocus: (ids: string[], caption: string) => void
  toggleLevel: (id: string) => void
  toggleCircuits: () => void
  setDraftPin: (p: State['draftPin']) => void
  reportFault: (f: { symptom: Symptom; description: string; componentIds: string[] }) => Fault
  setHealth: (id: string, health: Health, note: string) => void
  startDiagnosis: (faultId: string) => void
  appendText: (t: string) => void
  pushStep: (verdict: StepVerdict, options?: string[]) => Promise<StepOutcome>
  answerStep: (o: StepOutcome) => void
  conclude: (c: ToolInput<'conclude'>) => void
}

export const useApp = create<State>((set, get) => ({
  site: SAMPLE_SITE,
  mode: 'twin',
  competence: 'BA1',
  selectedId: null,
  focus: null,
  hiddenLevels: [],
  showCircuits: true,
  faults: [],
  draftPin: null,
  activeFaultId: null,
  log: [],
  pending: null,

  setMode: (mode) => set({ mode }),
  setCompetence: (competence) => set({ competence }),
  select: (selectedId) => set({ selectedId }),
  setFocus: (ids, caption) => set({ focus: { ids, caption } }),
  toggleLevel: (id) =>
    set((s) => ({ hiddenLevels: s.hiddenLevels.includes(id) ? s.hiddenLevels.filter((l) => l !== id) : [...s.hiddenLevels, id] })),
  toggleCircuits: () => set((s) => ({ showCircuits: !s.showCircuits })),
  setDraftPin: (draftPin) => set({ draftPin }),

  reportFault: ({ symptom, description, componentIds }) => {
    const s = get()
    const fault: Fault = {
      id: `f${Date.now().toString(36)}`,
      siteId: s.site.id,
      symptom,
      description,
      componentIds,
      photoIds: [],
      position: s.draftPin ?? undefined,
      status: 'open',
      createdAt: new Date().toISOString(),
    }
    set({ faults: [...s.faults, fault], draftPin: null })
    return fault
  },

  setHealth: (id, health, note) =>
    set((s) => ({
      site: {
        ...s.site,
        components: s.site.components.map((c) => (c.id === id ? { ...c, health, attributes: { ...c.attributes, note } } : c)),
        circuits: s.site.circuits.map((c) => (c.id === id ? { ...c, health } : c)),
      },
    })),

  startDiagnosis: (faultId) =>
    set((s) => ({
      mode: 'diagnose',
      activeFaultId: faultId,
      log: [],
      pending: null,
      faults: s.faults.map((f) => (f.id === faultId ? { ...f, status: 'diagnosing' } : f)),
    })),

  appendText: (t) =>
    set((s) => {
      const last = s.log[s.log.length - 1]
      if (last?.kind === 'text') return { log: [...s.log.slice(0, -1), { kind: 'text', text: last.text + t }] }
      return { log: [...s.log, { kind: 'text', text: t }] }
    }),

  pushStep: (verdict, options) =>
    new Promise<StepOutcome>((resolve) => {
      set((s) => ({ log: [...s.log, { kind: 'step', verdict }], pending: { verdict, options, resolve } }))
      if (verdict.step.targetIds.length) get().setFocus(verdict.step.targetIds, verdict.step.title)
    }),

  answerStep: (outcome) => {
    const p = get().pending
    if (!p) return
    set((s) => ({
      pending: null,
      log: s.log.map((e) => (e.kind === 'step' && e.verdict === p.verdict ? { ...e, outcome } : e)),
    }))
    p.resolve(outcome)
  },

  conclude: (data) =>
    set((s) => ({
      log: [...s.log, { kind: 'conclusion', data }],
      faults: s.faults.map((f) =>
        f.id === s.activeFaultId ? { ...f, status: data.resolution === 'resolved' ? 'resolved' : 'escalated' } : f,
      ),
    })),
}))
