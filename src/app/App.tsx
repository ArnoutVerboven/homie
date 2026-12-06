import { lazy, Suspense } from 'react'
import { useApp, type Mode } from './store'
import { Inspector } from './Inspector'
import { ReportFault } from '@/faults/ReportFault'
import { DiagnosisPanel } from '@/diagnosis/DiagnosisPanel'
import { Onboarding } from '@/onboarding/Onboarding'
import { COMPETENCE_LABEL } from '@/domain/safety'
import { Competence } from '@/domain/model'

const SiteViewer = lazy(() => import('@/viewer/SiteViewer').then((m) => ({ default: m.SiteViewer })))

const TABS: [Mode, string][] = [
  ['twin', 'Twin'],
  ['report', 'Report fault'],
  ['diagnose', 'Diagnose'],
  ['onboard', 'Onboarding'],
]

export function App() {
  const { mode, setMode, site, hiddenLevels, toggleLevel, showCircuits, toggleCircuits, competence, setCompetence, focus } = useApp()
  return (
    <div className="app">
      <header>
        <strong className="brand">⚡ Homie</strong>
        <nav>
          {TABS.map(([m, label]) => (
            <button key={m} className={mode === m ? 'tab active' : 'tab'} onClick={() => setMode(m)}>
              {label}
            </button>
          ))}
        </nav>
        <select value={competence} onChange={(e) => setCompetence(e.target.value as Competence)} title="Who is doing the work?">
          {Competence.options.map((c) => (
            <option key={c} value={c}>
              {COMPETENCE_LABEL[c]}
            </option>
          ))}
        </select>
      </header>
      <main>
        <section className="viewer">
          <Suspense fallback={<div className="loading">Loading 3D model…</div>}>
            <SiteViewer />
          </Suspense>
          <div className="overlay">
            {site.levels.map((l) => (
              <label key={l.id}>
                <input type="checkbox" checked={!hiddenLevels.includes(l.id)} onChange={() => toggleLevel(l.id)} /> {l.name}
              </label>
            ))}
            <label>
              <input type="checkbox" checked={showCircuits} onChange={toggleCircuits} /> Circuits
            </label>
          </div>
          {focus && <div className="caption">{focus.caption}</div>}
        </section>
        <aside>
          {mode === 'twin' && <Inspector />}
          {mode === 'report' && <ReportFault />}
          {mode === 'diagnose' && <DiagnosisPanel />}
          {mode === 'onboard' && <Onboarding />}
        </aside>
      </main>
    </div>
  )
}
