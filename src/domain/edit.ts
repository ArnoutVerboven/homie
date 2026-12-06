/**
 * Manual editing of the twin (docs/editing.md): pure functions from site to site, so the store
 * can keep an undo history of snapshots and every edit is testable.
 *
 * Placement follows werf's rule: snap to what the building offers (walls, ceilings), never to an
 * abstract grid. A socket tapped near a wall lands on the wall at socket height; a light lands
 * on the ceiling. The circuit is guessed from neighbours and marked as a guess.
 */
import type { Component, ComponentKind, Site } from './model'

export type Pt = { x: number; y: number }

/** What the edit palette offers, in order. Heights are typical Belgian mounting heights (m). */
export const PALETTE: { kind: ComponentKind; label: string; icon: string; mount: 'wall' | 'ceiling' | 'floor'; z: number }[] = [
  { kind: 'socket', label: 'Socket', icon: '🔌', mount: 'wall', z: 0.3 },
  { kind: 'switch', label: 'Switch', icon: '🎚️', mount: 'wall', z: 1.1 },
  { kind: 'light', label: 'Light', icon: '💡', mount: 'ceiling', z: 0 },
  { kind: 'fixed_appliance', label: 'Appliance', icon: '🔥', mount: 'floor', z: 0.5 },
  { kind: 'junction_box', label: 'Junction box', icon: '📦', mount: 'ceiling', z: -0.25 },
  { kind: 'ev_charger', label: 'EV charger', icon: '🚗', mount: 'wall', z: 1.2 },
  { kind: 'pv_inverter', label: 'PV inverter', icon: '☀️', mount: 'wall', z: 1.5 },
]

const SNAP_DISTANCE = 0.6 // m: closer than this to a wall → on the wall

export function pointInPolygon(p: Pt, poly: [number, number][]): boolean {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]!
    const [xj, yj] = poly[j]!
    if (yi > p.y !== yj > p.y && p.x < ((xj - xi) * (p.y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}

export function roomAt(site: Site, levelId: string, p: Pt) {
  return site.rooms.find((r) => r.levelId === levelId && pointInPolygon(p, r.polygon))
}

function nearestOnSegment(p: Pt, a: Pt, b: Pt): { point: Pt; distance: number } {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const len2 = dx * dx + dy * dy || 1
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / len2))
  const point = { x: a.x + t * dx, y: a.y + t * dy }
  return { point, distance: Math.hypot(p.x - point.x, p.y - point.y) }
}

/** Nearest point on any wall of the level's rooms, if within reach. */
export function snapToWall(site: Site, levelId: string, p: Pt, reach = SNAP_DISTANCE): Pt | null {
  let best: { point: Pt; distance: number } | null = null
  for (const r of site.rooms) {
    if (r.levelId !== levelId) continue
    r.polygon.forEach(([x, y], i) => {
      const [x2, y2] = r.polygon[(i + 1) % r.polygon.length]!
      const n = nearestOnSegment(p, { x, y }, { x: x2, y: y2 })
      if (!best || n.distance < best.distance) best = n
    })
  }
  const found = best as { point: Pt; distance: number } | null
  return found && found.distance <= reach ? found.point : null
}

/** Where a palette item lands when the user taps plan point p on a level. */
export function placementFor(site: Site, kind: ComponentKind, levelId: string, p: Pt): { position: Component['position']; roomId?: string } {
  const spec = PALETTE.find((s) => s.kind === kind) ?? PALETTE[0]!
  const height = site.levels.find((l) => l.id === levelId)?.height ?? 2.6
  const onWall = spec.mount === 'wall' ? snapToWall(site, levelId, p) : null
  const xy = onWall ?? p
  const z = spec.mount === 'ceiling' ? height - 0.05 + spec.z : spec.z
  // A point on a shared wall belongs to the room the user tapped in, not the neighbour.
  const room = roomAt(site, levelId, p) ?? roomAt(site, levelId, xy)
  return { position: { x: round(xy.x), y: round(xy.y), z: round(z) }, roomId: room?.id }
}

const round = (n: number) => Math.round(n * 100) / 100

const CLASS: Partial<Record<ComponentKind, 'lighting' | 'sockets'>> = {
  light: 'lighting',
  switch: 'lighting',
  socket: 'sockets',
  junction_box: 'lighting',
}

/**
 * Best-guess circuit for a new point: a shared circuit of the same class (lighting / sockets)
 * already serving that room, else that level, else none. Dedicated appliances get none: the
 * user picks or creates one.
 */
export function guessCircuit(site: Site, kind: ComponentKind, levelId: string, roomId?: string): string | undefined {
  const cls = CLASS[kind]
  if (!cls) return undefined
  const byId = new Map(site.components.map((c) => [c.id, c]))
  const candidates = site.circuits.filter((k) => !k.dedicated)
  const score = (roomMatch: boolean) =>
    candidates.find((k) =>
      k.pointIds.some((pid) => {
        const c = byId.get(pid)
        return c && CLASS[c.kind] === cls && c.levelId === levelId && (!roomMatch || c.roomId === roomId)
      }),
    )
  return (roomId ? score(true) : undefined)?.id ?? score(false)?.id
}

let counter = 0
export function newId(kind: ComponentKind): string {
  counter = (counter + 1) % 1000
  return `${kind.slice(0, 3)}-${Date.now().toString(36)}${counter.toString(36)}`
}

export function addComponent(site: Site, kind: ComponentKind, levelId: string, p: Pt, id = newId(kind)): { site: Site; id: string } {
  const { position, roomId } = placementFor(site, kind, levelId, p)
  const circuitId = guessCircuit(site, kind, levelId, roomId)
  const spec = PALETTE.find((s) => s.kind === kind)
  const room = site.rooms.find((r) => r.id === roomId)
  const component: Component = {
    id,
    kind,
    label: `${spec?.label ?? kind}${room ? ` (${room.name})` : ''}`,
    levelId,
    roomId,
    position,
    circuitId,
    attributes: {},
    health: 'unknown',
    provenance: { source: 'user', confidence: circuitId ? 0.6 : 1, evidenceIds: [] },
  }
  return {
    id,
    site: {
      ...site,
      components: [...site.components, component],
      circuits: site.circuits.map((k) => (k.id === circuitId ? { ...k, pointIds: [...k.pointIds, id] } : k)),
      updatedAt: new Date().toISOString(),
    },
  }
}

/** Move a component to plan point p (same level), re-snapping wall-mounted kinds. */
export function moveComponent(site: Site, id: string, p: Pt): Site {
  const c = site.components.find((x) => x.id === id)
  if (!c) return site
  const spec = PALETTE.find((s) => s.kind === c.kind)
  let { x, y } = p
  let roomId = roomAt(site, c.levelId, p)?.id ?? c.roomId
  if (spec?.mount === 'wall') {
    const w = snapToWall(site, c.levelId, p)
    if (w) ({ x, y } = w)
  }
  if (!spec && c.roomId) roomId = roomAt(site, c.levelId, p)?.id ?? c.roomId
  return updateComponent(site, id, { position: { x: round(x), y: round(y), z: c.position.z }, roomId })
}

export function updateComponent(site: Site, id: string, patch: Partial<Omit<Component, 'id'>>): Site {
  return {
    ...site,
    components: site.components.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    updatedAt: new Date().toISOString(),
  }
}

/** Put a point on another circuit (or none); confirmed by the user, so full confidence. */
export function setCircuit(site: Site, id: string, circuitId: string | undefined): Site {
  const c = site.components.find((x) => x.id === id)
  if (!c) return site
  return {
    ...updateComponent(site, id, { circuitId, provenance: { ...c.provenance, source: 'user', confidence: 1 } }),
    circuits: site.circuits.map((k) => {
      const without = k.pointIds.filter((p) => p !== id)
      return k.id === circuitId ? { ...k, pointIds: [...without, id] } : { ...k, pointIds: without }
    }),
  }
}

export function removeComponent(site: Site, id: string): Site {
  return {
    ...site,
    components: site.components.filter((c) => c.id !== id && c.parentId !== id),
    circuits: site.circuits
      .filter((k) => k.protectiveDeviceId !== id)
      .map((k) => ({ ...k, pointIds: k.pointIds.filter((p) => p !== id) })),
    updatedAt: new Date().toISOString(),
  }
}
