/** Graph queries over the twin: what feeds what, what goes dead when a device trips. */
import type { Circuit, Component, Health, Site, Vec3 } from './model'

export type Index = {
  byId: Map<string, Component>
  circuitById: Map<string, Circuit>
  levelElevation: Map<string, number>
  levelHeight: Map<string, number>
}

export function indexSite(site: Site): Index {
  return {
    byId: new Map(site.components.map((c) => [c.id, c])),
    circuitById: new Map(site.circuits.map((c) => [c.id, c])),
    levelElevation: new Map(site.levels.map((l) => [l.id, l.elevation])),
    levelHeight: new Map(site.levels.map((l) => [l.id, l.height])),
  }
}

/** Point → breaker → RCD → main switch → panel. The first element is the component itself. */
export function upstream(site: Site, id: string, idx = indexSite(site)): Component[] {
  const chain: Component[] = []
  const seen = new Set<string>()
  let cur = idx.byId.get(id)
  while (cur && !seen.has(cur.id)) {
    chain.push(cur)
    seen.add(cur.id)
    const viaCircuit =
      cur.circuitId && cur.kind !== 'breaker' && cur.kind !== 'rcbo'
        ? idx.circuitById.get(cur.circuitId)?.protectiveDeviceId
        : undefined
    const next = viaCircuit ?? cur.parentId
    cur = next ? idx.byId.get(next) : undefined
  }
  return chain
}

/** Everything that loses power when `id` opens (a breaker, an RCD, the main switch). */
export function downstream(site: Site, id: string, idx = indexSite(site)): Component[] {
  return site.components.filter((c) => c.id !== id && upstream(site, c.id, idx).some((u) => u.id === id))
}

export function circuitOf(site: Site, componentId: string, idx = indexSite(site)): Circuit | undefined {
  const c = idx.byId.get(componentId)
  return c?.circuitId ? idx.circuitById.get(c.circuitId) : undefined
}

/** Absolute position (z includes the level's elevation). */
export function absolute(c: Component, idx: Index): Vec3 {
  return { ...c.position, z: c.position.z + (idx.levelElevation.get(c.levelId) ?? 0) }
}

/**
 * Schematic cable route for a circuit: up from the panel to the ceiling of each point's level,
 * along the ceiling in two straight legs, and down to the point. Real routes are unknown unless
 * documented (Circuit.routeConfidence); the viewer draws these dashed.
 */
export function schematicRoute(site: Site, circuit: Circuit, idx = indexSite(site)): Vec3[][] {
  const breaker = idx.byId.get(circuit.protectiveDeviceId)
  if (!breaker) return []
  const legs: Vec3[][] = []
  let from = absolute(breaker, idx)
  for (const pid of circuit.pointIds) {
    const p = idx.byId.get(pid)
    if (!p) continue
    const to = absolute(p, idx)
    const ceiling = (idx.levelElevation.get(p.levelId) ?? 0) + (idx.levelHeight.get(p.levelId) ?? 2.6) - 0.15
    legs.push([
      from,
      { ...from, z: ceiling },
      { x: to.x, y: from.y, z: ceiling },
      { x: to.x, y: to.y, z: ceiling },
      to,
    ])
    from = to
  }
  return legs
}

const WORST: Health[] = ['fault', 'warning', 'unknown', 'ok']

/** A circuit is as healthy as its worst point or device. */
export function circuitHealth(site: Site, circuit: Circuit, idx = indexSite(site)): Health {
  const members = [circuit.protectiveDeviceId, ...circuit.pointIds]
    .map((id) => idx.byId.get(id)?.health)
    .filter((h): h is Health => !!h)
  return WORST.find((h) => members.includes(h) || circuit.health === h) ?? 'unknown'
}

/** Compact text summary of the twin for model context (kept small; tools fetch details). */
export function summarize(site: Site): string {
  const idx = indexSite(site)
  const lines = [
    `Site "${site.name}" (${site.country}, ${site.code}), supply ${site.supply.phases}, earthing ${site.supply.earthing}, main ${site.supply.mainFuseA ?? '?'} A.`,
    `Levels: ${site.levels.map((l) => `${l.id}=${l.name}`).join(', ')}.`,
    `Rooms: ${site.rooms.map((r) => `${r.id}=${r.name}${r.wet ? ' (wet)' : ''}`).join(', ')}.`,
    'Protection:',
    ...site.components
      .filter((c) => ['main_switch', 'rcd', 'rcbo', 'surge_protector'].includes(c.kind))
      .map((c) => `- ${c.id} ${c.label} [${c.health}]`),
    'Circuits:',
    ...site.circuits.map((c) => {
      const b = idx.byId.get(c.protectiveDeviceId)
      const rcd = b?.parentId ? idx.byId.get(b.parentId)?.id : '?'
      return `- ${c.label} ${c.name}: ${b?.protection?.curve ?? ''}${b?.protection?.ratingA ?? '?'} A, ${c.cableCrossSectionMm2 ?? '?'} mm², via ${rcd}, ${c.pointIds.length} points, health ${circuitHealth(site, c, idx)}`
    }),
  ]
  const issues = site.components.filter((c) => c.health === 'warning' || c.health === 'fault')
  if (issues.length) {
    lines.push('Known issues:', ...issues.map((c) => `- ${c.id} ${c.label}: ${c.health} ${JSON.stringify(c.attributes)}`))
  }
  return lines.join('\n')
}
