import { useApp } from '@/app/store'
import { circuitOf, downstream, indexSite, upstream } from '@/domain/topology'

/** Details of the selected component: what feeds it, what it feeds, what we know and how sure. */
export function Inspector() {
  const { site, selectedId, select, setMode } = useApp()
  if (!selectedId) {
    return (
      <div className="panel-body">
        <h2>{site.name}</h2>
        <p className="hint">Tap any marker in the model. Dashed lines are schematic cable routes (real routes in walls are rarely known).</p>
        <h3>Circuits</h3>
        <ul className="list">
          {site.circuits.map((c) => (
            <li key={c.id}>
              <button className="link" onClick={() => select(c.protectiveDeviceId)}>
                <b>{c.label}</b> {c.name}
              </button>
              <span className="muted"> · {c.pointIds.length} pts · {c.cableCrossSectionMm2} mm²</span>
            </li>
          ))}
        </ul>
        <h3>Measurements</h3>
        <ul className="list">
          {site.measurements.map((m) => (
            <li key={m.id}>
              {m.kind.replace(/_/g, ' ')} on {m.targetId}: <b>{m.value} {m.unit}</b> <span className="muted">({m.source}, {m.takenAt})</span>
            </li>
          ))}
        </ul>
      </div>
    )
  }
  const idx = indexSite(site)
  const c = idx.byId.get(selectedId)
  if (!c) return null
  const circuit = circuitOf(site, c.id, idx)
  const up = upstream(site, c.id, idx).slice(1)
  const down = ['breaker', 'rcd', 'rcbo', 'main_switch'].includes(c.kind) ? downstream(site, c.id, idx) : []
  return (
    <div className="panel-body">
      <h2>{c.label}</h2>
      <p>
        <span className={`dot ${c.health}`} /> {c.kind.replace(/_/g, ' ')} · {site.rooms.find((r) => r.id === c.roomId)?.name ?? 'outside'} ·{' '}
        <span className="muted">
          {c.provenance.source} ({Math.round(c.provenance.confidence * 100)}%)
        </span>
      </p>
      {c.protection && (
        <p>
          {c.protection.curve}
          {c.protection.ratingA} A{c.protection.sensitivitymA ? ` · ${c.protection.sensitivitymA} mA type ${c.protection.rcdType}` : ''}
        </p>
      )}
      {Object.entries(c.attributes).map(([k, v]) => (
        <p key={k} className="note">
          {k}: {String(v)}
        </p>
      ))}
      {circuit && (
        <p>
          Circuit <b>{circuit.label}</b> {circuit.name} ({circuit.cableType})
        </p>
      )}
      {up.length > 0 && <p className="muted">Fed by: {up.map((u) => u.label).join(' ← ')}</p>}
      {down.length > 0 && (
        <p className="muted">
          Trips → {down.length} items lose power: {down.filter((d) => !['breaker', 'rcd'].includes(d.kind)).slice(0, 8).map((d) => d.label).join(', ')}
          {down.length > 8 ? '…' : ''}
        </p>
      )}
      <button className="primary" onClick={() => setMode('report')}>
        Report a problem here
      </button>
    </div>
  )
}
