import { useState } from 'react'
import { useApp } from '@/app/store'
import { Symptom } from '@/domain/model'
import { EMERGENCY_GUIDANCE, isEmergency } from '@/domain/safety'
import { ModelToggle } from '@/diagnosis/DiagnosisPanel'
import { demoMode } from '@/services/config'

const LABEL: Record<Symptom, string> = {
  rcd_trips: 'An RCD (differential) keeps tripping',
  breaker_trips: 'A breaker keeps tripping',
  no_power_point: 'One socket or light is dead',
  no_power_circuit: 'A whole circuit/room is dead',
  no_power_house: 'No power in the whole house',
  flicker: 'Lights flicker or dim',
  buzzing: 'Buzzing or crackling sound',
  warm_component: 'Socket, switch or plug feels warm',
  burning_smell: 'Burning smell',
  smoke_or_sparks: 'Smoke or sparks',
  scorch_marks: 'Brown/black marks on a socket or switch',
  shock_or_tingle: 'Got a shock or tingle',
  water_contact: 'Water near or in electrics',
  high_consumption: 'Consumption unexpectedly high',
  other: 'Something else',
}

export function EmergencyCard() {
  return (
    <div className="card emergency" role="alert">
      <h3>Stop. Safety first.</h3>
      <ol>
        {EMERGENCY_GUIDANCE.map((g) => (
          <li key={g}>{g}</li>
        ))}
      </ol>
    </div>
  )
}

export function ReportFault() {
  const { draftPin, selectedId, site, reportFault, startDiagnosis, faults, user } = useApp()
  const [symptom, setSymptom] = useState<Symptom>('rcd_trips')
  const [description, setDescription] = useState('')
  const selected = site.components.find((c) => c.id === selectedId)
  const emergency = isEmergency(symptom)

  return (
    <div className="panel-body">
      <h2>Report a fault</h2>
      <p className="hint">Tap the item in the 3D model (or tap a room to drop a pin), then describe what happens.</p>
      <label>
        What is happening?
        <select value={symptom} onChange={(e) => setSymptom(e.target.value as Symptom)}>
          {Symptom.options.map((s) => (
            <option key={s} value={s}>
              {LABEL[s]}
            </option>
          ))}
        </select>
      </label>
      {emergency && <EmergencyCard />}
      <label>
        Details (when, how often, what was running)
        <textarea rows={3} value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Trips every evening when the oven and dishwasher run" />
      </label>
      <p className="chips">
        {selected && <span className="chip">📍 {selected.label}</span>}
        {draftPin && <span className="chip">📌 pin on {site.levels.find((l) => l.id === draftPin.levelId)?.name}</span>}
        {!selected && !draftPin && <span className="chip muted">Nothing pinned yet (optional)</span>}
      </p>
      {!emergency && !demoMode && (
        <label className="inline">
          AI <ModelToggle />
        </label>
      )}
      {!demoMode && !user && !emergency ? (
        <button className="primary" onClick={() => void import('@/services/sync').then((m) => m.signIn())}>
          Sign in with Google to start
        </button>
      ) : (
      <button
        className="primary"
        onClick={() => {
          const f = reportFault({ symptom, description, componentIds: selected ? [selected.id] : [] })
          if (!emergency) startDiagnosis(f.id)
        }}
      >
        {emergency ? 'Log it (no self-diagnosis)' : 'Report and start diagnosis'}
      </button>
      )}
      {faults.length > 0 && (
        <>
          <h3>Faults on this site</h3>
          <ul className="list">
            {faults.map((f) => (
              <li key={f.id}>
                <span className={`dot ${f.status}`} /> {LABEL[f.symptom]} · {f.status}
                {f.status === 'open' && !isEmergency(f.symptom) && <button onClick={() => startDiagnosis(f.id)}>Diagnose</button>}
              </li>
            ))}
          </ul>
        </>
      )}
    </div>
  )
}
