import { describe, expect, it } from 'vitest'
import { SAMPLE_SITE as site } from './sampleSite'
import { addComponent, guessCircuit, moveComponent, removeComponent, roomAt, setCircuit, snapToWall } from './edit'
import { Site } from './model'
import { indexSite, schematicRoute } from './topology'

describe('placement', () => {
  it('finds the room under a point', () => expect(roomAt(site, 'L0', { x: 4, y: 3 })?.id).toBe('living'))
  it('snaps to a wall within reach only', () => {
    expect(snapToWall(site, 'L0', { x: 5.7, y: 3 })).toEqual({ x: 6, y: 3 })
    expect(snapToWall(site, 'L0', { x: 4, y: 3.5 })).toBeNull()
  })
  it('puts a new socket on the wall at socket height, in the tapped room, on a socket circuit there', () => {
    const { site: next, id } = addComponent(site, 'socket', 'L0', { x: 5.7, y: 3 }, 'new1')
    const c = next.components.find((x) => x.id === id)!
    expect(c.position).toEqual({ x: 6, y: 3, z: 0.3 })
    expect(c.roomId).toBe('living')
    expect(c.label).toBe('Socket (Living & dining)')
    expect(c.circuitId).toBeDefined()
    expect(next.circuits.find((k) => k.id === c.circuitId)?.pointIds).toContain(id)
    expect(c.provenance.confidence).toBeLessThan(1) // a guess until the user confirms
    expect(Site.safeParse(next).success).toBe(true)
    // It shows up in the circuit's schematic route.
    expect(schematicRoute(next, next.circuits.find((k) => k.id === c.circuitId)!, indexSite(next)).length).toBeGreaterThan(0)
  })
  it('puts a light on the ceiling', () => {
    const { site: next, id } = addComponent(site, 'light', 'L1', { x: 4.5, y: 2.5 }, 'new2')
    expect(next.components.find((x) => x.id === id)!.position.z).toBeCloseTo(2.55)
  })
  it('never guesses a circuit for a dedicated appliance', () => expect(guessCircuit(site, 'fixed_appliance', 'L0', 'kitchen')).toBeUndefined())
})

describe('editing', () => {
  const { site: withSocket, id } = addComponent(site, 'socket', 'L0', { x: 5.7, y: 3 }, 'new1')
  it('moves along walls and updates the room', () => {
    const moved = moveComponent(withSocket, id, { x: 0.2, y: 8.5 })
    const c = moved.components.find((x) => x.id === id)!
    expect(c.position).toMatchObject({ x: 0, y: 8.5, z: 0.3 })
    expect(c.roomId).toBe('kitchen')
  })
  it('re-assigns the circuit with full confidence', () => {
    const other = site.circuits.find((k) => k.id !== withSocket.components.find((c) => c.id === id)!.circuitId)!
    const next = setCircuit(withSocket, id, other.id)
    expect(next.circuits.filter((k) => k.pointIds.includes(id)).map((k) => k.id)).toEqual([other.id])
    expect(next.components.find((c) => c.id === id)!.provenance.confidence).toBe(1)
  })
  it('deletes the point and its circuit references', () => {
    const next = removeComponent(withSocket, id)
    expect(next.components.some((c) => c.id === id)).toBe(false)
    expect(next.circuits.some((k) => k.pointIds.includes(id))).toBe(false)
  })
  it('does not mutate the input (undo relies on snapshots)', () => {
    const before = JSON.stringify(site)
    addComponent(site, 'switch', 'L0', { x: 1, y: 1 })
    moveComponent(site, site.components[0]!.id, { x: 1, y: 1 })
    expect(JSON.stringify(site)).toBe(before)
  })
})
