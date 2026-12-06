/**
 * Manual editing (docs/editing.md), werf-style: pick a thing, tap where it goes, done. No
 * dialogs; every change is one undo step; Escape cancels whatever is armed.
 */
import { useEffect } from 'react'
import { useApp } from '@/app/store'
import { PALETTE } from '@/domain/edit'

/** Floating bar over the 3D view: what to add, undo/redo. */
export function EditBar() {
  const { placing, setPlacing, moving, setMoving, undo, redo, past, future } = useApp()
  return (
    <div className="editbar">
      <div className="palette">
        {PALETTE.map((p) => (
          <button key={p.kind} className={placing === p.kind ? 'on' : ''} onClick={() => setPlacing(placing === p.kind ? null : p.kind)} title={`Add ${p.label}`}>
            <span aria-hidden>{p.icon}</span>
            <small>{p.label}</small>
          </button>
        ))}
      </div>
      <div className="editbar-row">
        <span className="hint">
          {placing
            ? `Tap in a room to add a ${PALETTE.find((p) => p.kind === placing)?.label.toLowerCase()}. It snaps to the nearest wall.`
            : moving
              ? 'Tap where it should go.'
              : 'Pick something to add, or tap an item to change it.'}
        </span>
        {(placing || moving) && (
          <button
            onClick={() => {
              setPlacing(null)
              setMoving(null)
            }}
          >
            Done
          </button>
        )}
        <button onClick={undo} disabled={!past.length} title="Undo (Ctrl+Z)" aria-label="Undo">
          ↶
        </button>
        <button onClick={redo} disabled={!future.length} title="Redo (Ctrl+Shift+Z)" aria-label="Redo">
          ↷
        </button>
      </div>
    </div>
  )
}

/** Side panel in edit mode: the selected item's name, circuit, move and delete. */
export function EditPanel() {
  const { site, selectedId, editSelected, deleteSelected, setMoving, moving, resetSite, select } = useApp()
  const c = site.components.find((x) => x.id === selectedId)

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).closest('input, textarea, select')) return
      const s = useApp.getState()
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) s.redo()
        else s.undo()
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        s.redo()
      } else if (e.key === 'Escape') {
        s.setPlacing(null)
        s.setMoving(null)
        s.select(null)
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && s.selectedId) {
        s.deleteSelected()
      } else if (e.key.toLowerCase() === 'm' && s.selectedId) {
        s.setMoving(s.selectedId)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  if (!c) {
    return (
      <div className="panel-body">
        <h2>Edit the plan</h2>
        <ol className="steps">
          <li>Pick a socket, switch, light… in the bar on the model.</li>
          <li>Tap in the room where it is. Sockets and switches snap to the wall.</li>
          <li>Tap any item to rename it, move it, put it on another circuit or delete it.</li>
        </ol>
        <p className="hint">Upper floor in the way? Untick it top-left. Everything is saved on this device and can be undone.</p>
        <button
          onClick={() => {
            if (confirm('Replace your plan with the sample house? (You can undo.)')) resetSite()
          }}
        >
          Start over from the sample house
        </button>
      </div>
    )
  }

  const isProtection = ['breaker', 'rcd', 'rcbo', 'main_switch', 'panel', 'meter', 'grid_connection'].includes(c.kind)
  return (
    <div className="panel-body">
      <h2>{c.label}</h2>
      <label>
        Name
        <input key={c.id} defaultValue={c.label} onBlur={(e) => e.target.value.trim() && e.target.value !== c.label && editSelected({ label: e.target.value.trim() })} onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()} />
      </label>
      {!isProtection && (
        <label>
          Circuit {c.provenance.confidence < 1 && c.circuitId && <span className="muted">(guessed, please check)</span>}
          <select value={c.circuitId ?? ''} onChange={(e) => editSelected({ circuitId: e.target.value || null })}>
            <option value="">Don’t know</option>
            {site.circuits.map((k) => (
              <option key={k.id} value={k.id}>
                {k.label} · {k.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <div className="row">
        <button className={moving === c.id ? 'primary' : ''} onClick={() => setMoving(moving === c.id ? null : c.id)}>
          {moving === c.id ? 'Tap the new spot…' : '✥ Move'}
        </button>
        <button className="danger" onClick={deleteSelected}>
          🗑 Delete
        </button>
        <button onClick={() => select(null)}>Close</button>
      </div>
      {isProtection && <p className="hint">Panel devices come from the panel photo or diagram; change them in onboarding.</p>}
    </div>
  )
}
