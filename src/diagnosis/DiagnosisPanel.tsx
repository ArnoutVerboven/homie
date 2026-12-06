import { useEffect, useRef, useState } from 'react'
import { useApp } from '@/app/store'
import { openingMessage, runDiagnosis } from '@/ai/agent'
import { mockTransport } from '@/ai/mockTransport'
import type { Transport } from '@/ai/agent'
import { demoMode } from '@/services/config'
import { COMPETENCE_LABEL, ISOLATION_PROCEDURE } from '@/domain/safety'
import type { StepOutcome } from '@/ai/tools'
import { MODELS } from '@/ai/models'

/** Quick / Thorough, as in Moe's Garden. Applies to the next diagnosis. */
export function ModelToggle() {
  const model = useApp((s) => s.model)
  const setModel = useApp((s) => s.setModel)
  return (
    <div className="segmented" role="radiogroup" aria-label="AI model">
      {MODELS.map((m) => (
        <button key={m.id} role="radio" aria-checked={model === m.id} className={model === m.id ? 'on' : ''} title={m.hint} onClick={() => setModel(m.id)}>
          {m.label}
        </button>
      ))}
    </div>
  )
}

// Loads the Firebase SDK only when a real (non-demo) diagnosis starts.
const lazyFirebaseTransport: Transport = async (req, onChunk) => (await import('@/ai/firebaseTransport')).firebaseTransport(req, onChunk)

function StepCard({ index }: { index: number }) {
  const entry = useApp((s) => s.log[index])
  const pending = useApp((s) => s.pending)
  const answer = useApp((s) => s.answerStep)
  const [reading, setReading] = useState('')
  const [note, setNote] = useState('')
  const [isolated, setIsolated] = useState(false)
  if (entry?.kind !== 'step') return null
  const { verdict, outcome } = entry
  const { step } = verdict
  const active = pending?.verdict === verdict
  const send = (o: StepOutcome) => answer({ ...o, answer: o.answer ?? (note || undefined) })

  return (
    <div className={`card step ${verdict.allowed ? '' : 'blocked'} ${active ? 'active' : ''}`}>
      <div className="step-head">
        <span className="badge">{step.kind}</span>
        <span className={`badge comp ${step.requires}`} title={COMPETENCE_LABEL[step.requires]}>
          {step.requires}
        </span>
        <h4>{step.title}</h4>
      </div>
      <p>{step.instructions}</p>
      {step.measurement && (
        <p className="measure">
          🔧 {step.measurement.instrument} · expected: {step.measurement.expected}
        </p>
      )}
      {!verdict.allowed && <p className="blocked-reason">⛔ {verdict.reason}</p>}
      {active && verdict.allowed && step.isolateFirst && !isolated && (
        <div className="isolate">
          <h5>Make it safe first</h5>
          <ol>
            {ISOLATION_PROCEDURE.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ol>
          <button onClick={() => setIsolated(true)}>It is isolated and proven dead</button>
        </div>
      )}
      {active && verdict.allowed && (!step.isolateFirst || isolated) && (
        <div className="answer">
          {pending?.options?.length ? (
            <div className="options">
              {pending.options.map((o) => (
                <button key={o} onClick={() => send({ outcome: 'answered', answer: o })}>
                  {o}
                </button>
              ))}
            </div>
          ) : null}
          {step.kind === 'measure' && (
            <input inputMode="decimal" placeholder="Reading (number)" value={reading} onChange={(e) => setReading(e.target.value)} />
          )}
          <input placeholder="What did you see? (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="row">
            <button
              className="primary"
              onClick={() =>
                send({
                  outcome: step.kind === 'question' ? 'answered' : 'done',
                  reading: reading && step.measurement ? { value: Number(reading), unit: step.measurement.expected.replace(/[^a-zA-ZΩµ]/g, '') || '?' } : undefined,
                })
              }
            >
              Done
            </button>
            <button onClick={() => send({ outcome: 'unable' })}>I can’t do this</button>
            <button onClick={() => send({ outcome: 'skipped' })}>Skip</button>
          </div>
        </div>
      )}
      {outcome && (
        <p className="outcome">
          ↳ {outcome.outcome}
          {outcome.answer ? `: ${outcome.answer}` : ''}
          {outcome.reading ? ` (${outcome.reading.value} ${outcome.reading.unit})` : ''}
        </p>
      )}
    </div>
  )
}

export function DiagnosisPanel() {
  const { log, activeFaultId, faults, competence, model } = useApp()
  const fault = faults.find((f) => f.id === activeFaultId)
  const started = useRef<string | null>(null)

  useEffect(() => {
    if (!fault || started.current === fault.id) return
    started.current = fault.id
    const s = useApp.getState()
    const controller = new AbortController()
    const base = demoMode ? mockTransport(fault.symptom, competence, fault.componentIds) : lazyFirebaseTransport
    runDiagnosis({
      // The current twin goes with every step: set_health may have changed it.
      transport: (req, onChunk) => base({ ...req, site: useApp.getState().site }, onChunk),
      request: { diagnosisId: `${fault.id}-d1`, model: s.model, site: s.site, fault },
      contents: [openingMessage(fault, s.site)],
      signal: controller.signal,
      host: {
        site: () => useApp.getState().site,
        focus: (ids, caption) => useApp.getState().setFocus(ids, caption),
        setHealth: (id, h, n) => useApp.getState().setHealth(id, h, n),
        presentStep: (v, o) => useApp.getState().pushStep(v, o),
        onText: (t) => useApp.getState().appendText(t),
        onConclusion: (c) => useApp.getState().conclude(c),
      },
    }).catch((e: unknown) => useApp.getState().appendText(`\n\n⚠️ ${e instanceof Error ? e.message : String(e)}`))
  }, [fault, competence])

  if (!fault) return <div className="panel-body"><p className="hint">Report a fault first.</p></div>

  return (
    <div className="panel-body">
      <h2>Diagnosis</h2>
      <p className="hint">
        {demoMode ? 'Demo mode: standard playbook, no AI. ' : `AI: ${MODELS.find((m) => m.id === model)?.label ?? model}. `}Acting as:{' '}
        <b>{COMPETENCE_LABEL[competence]}</b>
      </p>
      {log.map((e, i) =>
        e.kind === 'text' ? (
          <p key={i} className="ai-text">{e.text}</p>
        ) : e.kind === 'step' ? (
          <StepCard key={i} index={i} />
        ) : (
          <div key={i} className="card conclusion">
            <h3>Conclusion · {e.data.resolution.replace('_', ' ')}</h3>
            <p><b>Likely cause:</b> {e.data.cause} ({Math.round(e.data.confidence * 100)}%)</p>
            <p>{e.data.summary}</p>
            {e.data.partsNeeded.length > 0 && <p><b>Parts:</b> {e.data.partsNeeded.join(', ')}</p>}
            <details>
              <summary>Hand-over for an electrician</summary>
              <pre>{e.data.handover}</pre>
            </details>
          </div>
        ),
      )}
    </div>
  )
}
