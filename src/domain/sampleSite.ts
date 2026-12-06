/**
 * Demo site: a Belgian terraced house (6 × 10 m, two floors) with a TT earthing system, a
 * 300 mA main RCD and a 30 mA RCD for the wet circuits, as a typical keuring-compliant install.
 * Used in demo mode, in tests, and as the AI's few-shot example of a well-formed twin.
 */
import type { Circuit, Component, ComponentKind, Measurement, Provenance, Room, RoomKind, Site } from './model'

const P: Provenance = { source: 'sample', confidence: 1, evidenceIds: [] }

const rect = (x0: number, y0: number, x1: number, y1: number): [number, number][] => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
]

const room = (id: string, levelId: string, name: string, kind: RoomKind, poly: [number, number][], wet = false): Room => ({
  id,
  levelId,
  name,
  kind,
  polygon: poly,
  wet,
  provenance: P,
})

const rooms: Room[] = [
  room('hall', 'L0', 'Hall', 'hall', rect(0, 0, 2, 4)),
  room('toilet', 'L0', 'Toilet', 'toilet', rect(0, 4, 2, 5.5), true),
  room('tech', 'L0', 'Technical room', 'technical', rect(0, 5.5, 2, 7)),
  room('living', 'L0', 'Living & dining', 'living', rect(2, 0, 6, 7)),
  room('kitchen', 'L0', 'Kitchen', 'kitchen', rect(0, 7, 6, 10)),
  room('landing', 'L1', 'Landing', 'hall', rect(0, 0, 3, 6)),
  room('bed1', 'L1', 'Main bedroom', 'bedroom', rect(3, 0, 6, 5)),
  room('bed2', 'L1', 'Bedroom 2', 'bedroom', rect(3, 5, 6, 10)),
  room('bath', 'L1', 'Bathroom', 'bathroom', rect(0, 6, 3, 10), true),
]

const components: Component[] = []
const add = (
  id: string,
  kind: ComponentKind,
  label: string,
  levelId: string,
  roomId: string | undefined,
  [x, y, z]: [number, number, number],
  extra: Partial<Component> = {},
) => {
  components.push({
    id,
    kind,
    label,
    levelId,
    roomId,
    position: { x, y, z },
    attributes: {},
    health: 'ok',
    provenance: P,
    ...extra,
  })
}

// Supply side, technical room, wall x = 0.
add('grid', 'grid_connection', 'Grid connection', 'L0', 'tech', [0.05, 6.9, 0.4])
add('meter', 'meter', 'Digital meter (P1)', 'L0', 'tech', [0.05, 6.7, 1.6], { attributes: { p1: true } })
add('earth', 'earth_electrode', 'Earth loop', 'L0', undefined, [0.3, 6.5, -0.4])
add('panel', 'panel', 'Distribution board', 'L0', 'tech', [0.05, 6.1, 1.4])
add('main', 'main_switch', 'Main switch 40 A', 'L0', 'tech', [0.08, 6.45, 1.75], { parentId: 'panel', protection: { ratingA: 40, poles: 2 } })
add('spd', 'surge_protector', 'Surge protector', 'L0', 'tech', [0.08, 6.3, 1.75], { parentId: 'main' })
add('rcd300', 'rcd', 'RCD 300 mA (general)', 'L0', 'tech', [0.08, 6.15, 1.75], {
  parentId: 'main',
  protection: { ratingA: 40, sensitivitymA: 300, rcdType: 'A', poles: 2 },
})
add('rcd30', 'rcd', 'RCD 30 mA (wet rooms)', 'L0', 'tech', [0.08, 5.95, 1.75], {
  parentId: 'main',
  protection: { ratingA: 40, sensitivitymA: 30, rcdType: 'A', poles: 2 },
})

type CircuitDef = {
  label: string
  name: string
  rcd: 'rcd300' | 'rcd30'
  ratingA: number
  mm2: number
  dedicated?: boolean
  points: [string, ComponentKind, string, string, string, [number, number, number]][]
}

const circuitDefs: CircuitDef[] = [
  {
    label: 'A1', name: 'Ground floor lighting', rcd: 'rcd300', ratingA: 16, mm2: 1.5,
    points: [
      ['A1.1', 'switch', 'Hall switch', 'L0', 'hall', [1.9, 0.3, 1.1]],
      ['A1.2', 'light', 'Hall light', 'L0', 'hall', [1, 2, 2.55]],
      ['A1.3', 'light', 'Toilet light', 'L0', 'toilet', [1, 4.75, 2.55]],
      ['A1.4', 'light', 'Living light', 'L0', 'living', [4, 2.5, 2.55]],
      ['A1.5', 'light', 'Dining light', 'L0', 'living', [4, 5.5, 2.55]],
      ['A1.6', 'light', 'Kitchen light', 'L0', 'kitchen', [3, 8.5, 2.55]],
    ],
  },
  {
    label: 'A2', name: 'Living sockets', rcd: 'rcd300', ratingA: 20, mm2: 2.5,
    points: [
      ['A2.1', 'socket', 'Living socket (TV)', 'L0', 'living', [5.95, 1.5, 0.3]],
      ['A2.2', 'socket', 'Living socket (sofa)', 'L0', 'living', [5.95, 4, 0.3]],
      ['A2.3', 'socket', 'Dining socket', 'L0', 'living', [4, 6.95, 0.3]],
      ['A2.4', 'socket', 'Living socket (window)', 'L0', 'living', [3, 0.05, 0.3]],
    ],
  },
  {
    label: 'A3', name: 'Kitchen sockets', rcd: 'rcd300', ratingA: 20, mm2: 2.5,
    points: [
      ['A3.1', 'socket', 'Counter socket (left)', 'L0', 'kitchen', [1, 9.95, 1.1]],
      ['A3.2', 'socket', 'Counter socket (window)', 'L0', 'kitchen', [2.5, 9.95, 1.1]],
      ['A3.3', 'socket', 'Fridge socket', 'L0', 'kitchen', [5.95, 9, 0.3]],
    ],
  },
  { label: 'A4', name: 'Oven', rcd: 'rcd300', ratingA: 20, mm2: 2.5, dedicated: true, points: [['A4.1', 'fixed_appliance', 'Oven', 'L0', 'kitchen', [4.2, 9.7, 0.9]]] },
  { label: 'A5', name: 'Induction hob', rcd: 'rcd300', ratingA: 32, mm2: 6, dedicated: true, points: [['A5.1', 'fixed_appliance', 'Induction hob', 'L0', 'kitchen', [5.2, 9.7, 0.9]]] },
  {
    label: 'A6', name: 'First floor lighting', rcd: 'rcd300', ratingA: 16, mm2: 1.5,
    points: [
      ['A6.1', 'light', 'Landing light', 'L1', 'landing', [1.5, 3, 2.55]],
      ['A6.2', 'light', 'Main bedroom light', 'L1', 'bed1', [4.5, 2.5, 2.55]],
      ['A6.3', 'light', 'Bedroom 2 light', 'L1', 'bed2', [4.5, 7.5, 2.55]],
      ['A6.4', 'light', 'Bathroom light', 'L1', 'bath', [1.5, 8, 2.55]],
    ],
  },
  {
    label: 'A7', name: 'Bedroom sockets', rcd: 'rcd300', ratingA: 20, mm2: 2.5,
    points: [
      ['A7.1', 'socket', 'Bed socket (left)', 'L1', 'bed1', [3.05, 1.5, 0.3]],
      ['A7.2', 'socket', 'Bed socket (right)', 'L1', 'bed1', [3.05, 3.5, 0.3]],
      ['A7.3', 'socket', 'Desk socket', 'L1', 'bed2', [5.95, 7.5, 0.3]],
    ],
  },
  { label: 'A8', name: 'Solar inverter', rcd: 'rcd300', ratingA: 20, mm2: 4, dedicated: true, points: [['A8.1', 'pv_inverter', 'PV inverter 4 kW', 'L0', 'tech', [1.95, 5.8, 1.5]]] },
  { label: 'B1', name: 'Bathroom sockets', rcd: 'rcd30', ratingA: 20, mm2: 2.5, points: [['B1.1', 'socket', 'Bathroom socket (vanity)', 'L1', 'bath', [2.95, 7, 1.2]]] },
  { label: 'B2', name: 'Washing machine', rcd: 'rcd30', ratingA: 20, mm2: 2.5, dedicated: true, points: [['B2.1', 'fixed_appliance', 'Washing machine', 'L0', 'tech', [1.5, 6.9, 0.5]]] },
]

const circuits: Circuit[] = circuitDefs.map((c, i) => {
  const breakerId = `cb-${c.label}`
  add(breakerId, 'breaker', `${c.label} · ${c.name}`, 'L0', 'tech', [0.08, 6.4 - (i % 5) * 0.12, i < 5 ? 1.55 : 1.35], {
    parentId: c.rcd,
    circuitId: c.label,
    protection: { ratingA: c.ratingA, curve: 'C', poles: 2 },
  })
  for (const [id, kind, label, levelId, roomId, pos] of c.points) {
    add(id, kind, label, levelId, roomId, pos, { circuitId: c.label })
  }
  return {
    id: c.label,
    label: c.label,
    name: c.name,
    protectiveDeviceId: breakerId,
    cableCrossSectionMm2: c.mm2,
    cableType: `XVB 3G${c.mm2}`,
    pointIds: c.points.map((p) => p[0]),
    dedicated: c.dedicated ?? false,
    routeConfidence: 'inferred',
    health: 'ok',
    provenance: P,
  }
})

// One thing to look at in the demo: discoloured kitchen socket.
const scorched = components.find((c) => c.id === 'A3.2')
if (scorched) {
  scorched.health = 'warning'
  scorched.attributes = { note: 'Brown discolouration around the left pin (photo 2026-11-28)' }
}

const measurements: Measurement[] = [
  { id: 'm1', kind: 'earth_resistance', value: 24, unit: 'Ω', targetId: 'earth', takenAt: '2024-03-12', source: 'keuring' },
  { id: 'm2', kind: 'rcd_trip_time', value: 22, unit: 'ms', targetId: 'rcd30', takenAt: '2024-03-12', source: 'keuring' },
  { id: 'm3', kind: 'insulation_resistance', value: 180, unit: 'MΩ', targetId: 'A3', takenAt: '2024-03-12', source: 'keuring' },
]

export const SAMPLE_SITE: Site = {
  id: 'demo',
  name: 'Demo house · Ghent',
  country: 'BE',
  code: 'AREI',
  supply: { phases: '1x230', mainFuseA: 40, earthing: 'TT' },
  levels: [
    { id: 'L0', name: 'Ground floor', elevation: 0, height: 2.6 },
    { id: 'L1', name: 'First floor', elevation: 2.9, height: 2.6 },
  ],
  rooms,
  components,
  circuits,
  measurements,
  updatedAt: '2026-12-06T00:00:00.000Z',
}
