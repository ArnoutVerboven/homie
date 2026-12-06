import { create } from 'zustand'
import { SAMPLE_SITE } from '@/domain/sampleSite'
import { Site, type Competence, type ComponentKind, type Fault, type Health, type Symptom, type Vec3 } from '@/domain/model'
import { addComponent, moveComponent, removeComponent, setCircuit, updateComponent, type Pt } from '@/domain/edit'
import { DEFAULT_MODEL, MODELS } from '@/ai/models'
import type { StepVerdict } from '@/domain/safety'
import type { StepOutcome, ToolInput } from '@/ai/tools'

export type Mode = 'twin' | 'edit' | 'report' | 'diagnose' | 'onboard'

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
  /** AI model for new diagnoses (Quick / Thorough). */
  model: string
  /** Edit mode: what the next tap places, or the id the next tap moves. */
  placing: ComponentKind | null
  moving: string | null
  past: Site[]
  future: Site[]
  /** Signed-in Google account (cloud mode only). */
  user: { uid: string; email: string; name: string } | null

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
  setModel: (id: string) => void
  setPlacing: (k: ComponentKind | null) => void
  setMoving: (id: string | null) => void
  /** A tap on the plan in edit mode: place the palette item or move the item being moved. */
  tapPlan: (levelId: string, p: Pt) => void
  editSelected: (patch: { label?: string; circuitId?: string | null }) => void
  deleteSelected: () => void
  undo: () => void
  redo: () => void
  resetSite: () => void
  /** Replace the twin without history (cloud load). */
  loadSite: (site: Site) => void
}

const SITE_KEY = 'homie.site.v1'
const MODEL_KEY = 'homie.model'
const HISTORY = 50

function storedSite(): Site {
  try {
    const raw = typeof localStorage !== 'undefined' ? localStorage.getItem(SITE_KEY) : null
    if (raw) return Site.parse(JSON.parse(raw))
  } catch {
    /* corrupt or old: fall back to the sample */
  }
  return SAMPLE_SITE
}

function storedModel(): string {
  const m = typeof localStorage !== 'undefined' ? localStorage.getItem(MODEL_KEY) : null
  return MODELS.some((x) => x.id === m) ? m! : DEFAULT_MODEL
}

export const useApp = create<State>((set, get) => ({
  site: storedSite(),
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
  model: storedModel(),
  placing: null,
  moving: null,
  past: [],
  future: [],
  user: null,

  setMode: (mode) => set({ mode, placing: null, moving: null }),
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

  setModel: (model) => {
    localStorage.setItem(MODEL_KEY, model)
    set({ model })
  },
  setPlacing: (placing) => set({ placing, moving: null }),
  setMoving: (moving) => set({ moving, placing: null }),

  tapPlan: (levelId, p) => {
    const { site, placing, moving } = get()
    if (placing) {
      const r = addComponent(site, placing, levelId, p)
      // Stay in place mode: adding three sockets is three taps.
      commit(r.site, { selectedId: r.id })
    } else if (moving) {
      const c = site.components.find((x) => x.id === moving)
      if (c && c.levelId !== levelId) {
        // Moving to another storey: keep height above that floor.
        commit(moveComponent(updateComponent(site, moving, { levelId }), moving, p), { moving: null })
      } else commit(moveComponent(site, moving, p), { moving: null })
    }
  },
  editSelected: ({ label, circuitId }) => {
    const { site, selectedId } = get()
    if (!selectedId) return
    let next = site
    if (label !== undefined) next = updateComponent(next, selectedId, { label })
    if (circuitId !== undefined) next = setCircuit(next, selectedId, circuitId ?? undefined)
    commit(next)
  },
  deleteSelected: () => {
    const { site, selectedId } = get()
    if (selectedId) commit(removeComponent(site, selectedId), { selectedId: null, moving: null })
  },
  undo: () => {
    const { past, site, future } = get()
    const prev = past[past.length - 1]
    if (prev) set({ site: prev, past: past.slice(0, -1), future: [site, ...future].slice(0, HISTORY) })
  },
  redo: () => {
    const { past, site, future } = get()
    const next = future[0]
    if (next) set({ site: next, future: future.slice(1), past: [...past, site].slice(-HISTORY) })
  },
  resetSite: () => commit(SAMPLE_SITE, { selectedId: null }),
  loadSite: (site) => set({ site, past: [], future: [] }),
}))

/** Every edit goes through here: one undo step each. */
function commit(site: Site, extra: Partial<State> = {}) {
  useApp.setState((s) => ({ site, past: [...s.past, s.site].slice(-HISTORY), future: [], ...extra }))
}

// Saved in the browser on every change (debounced); synced to the cloud when signed in.
let saveTimer: ReturnType<typeof setTimeout> | undefined
useApp.subscribe((s, prev) => {
  if (s.site === prev.site || typeof localStorage === 'undefined') return
  clearTimeout(saveTimer)
  saveTimer = setTimeout(() => localStorage.setItem(SITE_KEY, JSON.stringify(s.site)), 300)
})
