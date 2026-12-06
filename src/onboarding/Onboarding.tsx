import { useState } from 'react'
import { EVIDENCE } from './evidence'
import { demoMode } from '@/services/config'

/**
 * Onboarding checklist. Each upload goes to Storage (sites/{siteId}/evidence/{id}); the
 * `extractEvidence` function turns it into a twin fragment, and `assembleTwin` merges fragments
 * into the site, flagging conflicts for the customer to confirm (docs/ai.md §4).
 */
export function Onboarding() {
  const [done, setDone] = useState<Record<string, boolean>>({})
  const total = EVIDENCE.reduce((m, e) => m + e.minutes, 0)
  return (
    <div className="panel-body">
      <h2>Build your twin</h2>
      <p className="hint">
        About {total} minutes in total; only the panel photos are required. Everything else makes the model more precise.
        {demoMode && ' (Demo mode: uploads are simulated.)'}
      </p>
      <ol className="evidence">
        {EVIDENCE.map((e) => (
          <li key={e.kind} className={`card ${done[e.kind] ? 'done' : ''}`}>
            <div className="step-head">
              <h4>{e.title}</h4>
              <span className="badge">{e.required ? 'required' : `~${e.minutes} min`}</span>
            </div>
            <p>{e.ask}</p>
            <details>
              <summary>What we get from it</summary>
              <ul>
                {e.yields.map((y) => (
                  <li key={y}>{y}</li>
                ))}
              </ul>
              <p className="hint">Don’t have it? {e.ifMissing}</p>
            </details>
            {e.kind === 'circuit_mapping' || e.kind === 'p1_meter' ? (
              <button className="upload" onClick={() => setDone((d) => ({ ...d, [e.kind]: true }))}>
                {done[e.kind] ? '✓ Done' : e.kind === 'circuit_mapping' ? 'Start the walk' : 'Link meter'}
              </button>
            ) : (
              <label className="upload">
                <input
                  type="file"
                  accept="image/*,application/pdf,.usdz"
                  multiple
                  capture={e.kind === 'panel_photo' ? 'environment' : undefined}
                  onChange={() => setDone((d) => ({ ...d, [e.kind]: true }))}
                />
                {done[e.kind] ? '✓ Added' : 'Add photos / file'}
              </label>
            )}
          </li>
        ))}
      </ol>
    </div>
  )
}
