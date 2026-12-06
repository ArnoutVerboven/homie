/**
 * The site's electrical digital twin (DATA_MODEL.md). One schema for the browser, the AI tools
 * and Cloud Functions, so whatever the extraction models produce is validated against the same
 * shape the 3D viewer renders.
 *
 * Coordinates are in metres on the floor plan: x to the right, y "into" the plan, z up from the
 * level's floor. The viewer maps plan (x, y, z) to three.js (x, z + elevation, y).
 */
import { z } from 'zod'

export const Vec3 = z.object({ x: z.number(), y: z.number(), z: z.number() })
export type Vec3 = z.infer<typeof Vec3>

/** Where a fact came from. Drives how sure the UI looks (solid vs dashed) and what to verify. */
export const Provenance = z.object({
  source: z.enum([
    'keuring', // inspection report (keuringsverslag)
    'single_line', // eendraadschema
    'floor_plan', // situatieschema / architect plan
    'panel_photo', // photo of the verdeelkast
    'room_scan', // LiDAR / RoomPlan / photogrammetry
    'circuit_mapping', // guided "switch off breaker X, what went dead?" session
    'user', // typed or tapped by the user
    'ai_inferred', // filled in by a model without direct evidence
    'sample', // demo data
  ]),
  confidence: z.number().min(0).max(1),
  evidenceIds: z.array(z.string()).default([]), // uploads (documents/photos) backing this fact
})
export type Provenance = z.infer<typeof Provenance>

export const Health = z.enum(['ok', 'warning', 'fault', 'unknown'])
export type Health = z.infer<typeof Health>

export const Level = z.object({
  id: z.string(),
  name: z.string(),
  elevation: z.number(), // m above ground floor
  height: z.number().positive(), // floor-to-ceiling, m
})
export type Level = z.infer<typeof Level>

export const RoomKind = z.enum([
  'living',
  'kitchen',
  'bathroom',
  'toilet',
  'bedroom',
  'hall',
  'garage',
  'technical',
  'office',
  'outdoor',
  'other',
])
export type RoomKind = z.infer<typeof RoomKind>

export const Room = z.object({
  id: z.string(),
  levelId: z.string(),
  name: z.string(),
  kind: RoomKind,
  /** Footprint polygon in plan metres, counter-clockwise. */
  polygon: z.array(z.tuple([z.number(), z.number()])).min(3),
  /** Wet rooms need 30 mA protection and zone rules (AREI); the AI uses this. */
  wet: z.boolean().default(false),
  provenance: Provenance,
})
export type Room = z.infer<typeof Room>

export const ComponentKind = z.enum([
  // Supply side
  'grid_connection',
  'meter', // digital meter (P1 port) or analogue meter
  'main_switch',
  'panel', // verdeelkast / enclosure
  'rcd', // differentieelschakelaar
  'breaker', // automaat / MCB
  'rcbo',
  'surge_protector',
  'earth_electrode', // aardingslus / aardpen
  'earth_bar',
  // Final circuits
  'socket',
  'switch',
  'light',
  'junction_box',
  'fixed_appliance', // oven, cooktop, boiler, dishwasher, washing machine...
  // Energy assets
  'ev_charger',
  'pv_inverter',
  'battery',
  'heat_pump',
])
export type ComponentKind = z.infer<typeof ComponentKind>

export const ProtectionSpec = z.object({
  ratingA: z.number().positive().optional(), // nominal current
  curve: z.enum(['B', 'C', 'D']).optional(),
  sensitivitymA: z.number().positive().optional(), // RCD IΔn: 300 general, 30 wet rooms
  rcdType: z.enum(['AC', 'A', 'F', 'B']).optional(),
  poles: z.number().int().min(1).max(4).optional(),
  brand: z.string().optional(),
  model: z.string().optional(),
})
export type ProtectionSpec = z.infer<typeof ProtectionSpec>

export const Component = z.object({
  id: z.string(),
  kind: ComponentKind,
  label: z.string(), // "A3", "Kitchen socket by the window", "Oven"
  levelId: z.string(),
  roomId: z.string().optional(),
  position: Vec3,
  /** Upstream device: breaker → RCD → main switch; final points use circuitId instead. */
  parentId: z.string().optional(),
  circuitId: z.string().optional(),
  protection: ProtectionSpec.optional(),
  /** Free attributes the models extract: power (W), IP rating, age, condition notes. */
  attributes: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).default({}),
  health: Health.default('unknown'),
  provenance: Provenance,
})
export type Component = z.infer<typeof Component>

export const Circuit = z.object({
  id: z.string(),
  label: z.string(), // as written on the panel / single-line diagram: "A3"
  name: z.string(), // "Kitchen sockets"
  protectiveDeviceId: z.string(), // the breaker / RCBO feeding it
  cableCrossSectionMm2: z.number().positive().optional(), // 1.5 lighting, 2.5 sockets, 6 cooktop...
  cableType: z.string().optional(), // "XVB 3G2.5", "VOB in tube"
  /** Points in daisy-chain order from the panel. Unknown order = mapping order. */
  pointIds: z.array(z.string()),
  dedicated: z.boolean().default(false), // single-appliance circuit
  /**
   * Cable routes in walls are rarely known, even to the electrician. 'documented' only when a plan
   * or photo shows the route; otherwise the viewer draws a schematic route, visibly dashed.
   */
  routeConfidence: z.enum(['documented', 'inferred']).default('inferred'),
  health: Health.default('unknown'),
  provenance: Provenance,
})
export type Circuit = z.infer<typeof Circuit>

export const MeasurementKind = z.enum([
  'earth_resistance', // Ω, from the keuring or an earth tester
  'insulation_resistance', // MΩ at 500 V DC, per circuit
  'rcd_trip_time', // ms
  'rcd_trip_current', // mA
  'voltage_l_n', // V
  'voltage_l_pe', // V
  'voltage_n_pe', // V (a few volts is normal; more hints at a neutral problem)
  'loop_impedance', // Ω
  'pe_continuity', // Ω
  'load_current', // A, clamp meter
  'power_draw', // W, P1 port
])
export type MeasurementKind = z.infer<typeof MeasurementKind>

export const Measurement = z.object({
  id: z.string(),
  kind: MeasurementKind,
  value: z.number(),
  unit: z.string(),
  targetId: z.string(), // component or circuit
  takenAt: z.string(), // ISO date
  source: z.enum(['keuring', 'user', 'p1_meter', 'electrician']),
  note: z.string().optional(),
})
export type Measurement = z.infer<typeof Measurement>

export const Site = z.object({
  id: z.string(),
  name: z.string(),
  country: z.string().default('BE'),
  /** Standard the installation is judged against: AREI/RGIE in Belgium. */
  code: z.string().default('AREI'),
  supply: z.object({
    phases: z.enum(['1x230', '3x230', '3x400+N']).default('1x230'),
    mainFuseA: z.number().positive().optional(),
    earthing: z.enum(['TT', 'TN-S', 'TN-C-S', 'IT']).default('TT'),
  }),
  levels: z.array(Level).min(1),
  rooms: z.array(Room),
  components: z.array(Component),
  circuits: z.array(Circuit),
  measurements: z.array(Measurement).default([]),
  updatedAt: z.string(),
})
export type Site = z.infer<typeof Site>

// ---------------------------------------------------------------------------------------------
// Faults and diagnosis

export const Symptom = z.enum([
  'rcd_trips',
  'breaker_trips',
  'no_power_point', // one socket/light dead
  'no_power_circuit',
  'no_power_house',
  'flicker',
  'buzzing',
  'warm_component',
  'burning_smell',
  'smoke_or_sparks',
  'scorch_marks',
  'shock_or_tingle',
  'water_contact',
  'high_consumption',
  'other',
])
export type Symptom = z.infer<typeof Symptom>

export const Fault = z.object({
  id: z.string(),
  siteId: z.string(),
  symptom: Symptom,
  description: z.string(),
  /** Pin on the 3D map; components the user tapped. */
  position: Vec3.extend({ levelId: z.string() }).optional(),
  componentIds: z.array(z.string()).default([]),
  photoIds: z.array(z.string()).default([]),
  status: z.enum(['open', 'diagnosing', 'resolved', 'escalated']).default('open'),
  createdAt: z.string(),
})
export type Fault = z.infer<typeof Fault>

/**
 * AREI competence classes. BA1: ordinary person. BA4: instructed by a skilled person.
 * BA5: skilled (electrician). Every diagnosis step declares the class it needs (docs/safety.md).
 */
export const Competence = z.enum(['BA1', 'BA4', 'BA5'])
export type Competence = z.infer<typeof Competence>

export const StepKind = z.enum([
  'observe', // look, listen, smell; read a label
  'question', // ask the user something
  'operate', // flip a breaker, press RCD test, unplug an appliance
  'measure', // take a reading with an instrument
  'repair', // replace / tighten / rewire
  'escalate', // hand over to an electrician / grid operator / emergency
])
export type StepKind = z.infer<typeof StepKind>

export const DiagnosisStep = z.object({
  id: z.string(),
  kind: StepKind,
  title: z.string(),
  instructions: z.string(),
  targetIds: z.array(z.string()).default([]), // highlighted in 3D
  /** Hazards the step involves; the policy derives the competence floor from these. */
  hazards: z
    .array(
      z.enum([
        'opens_panel', // distribution board cover off: exposed busbars, upstream of breakers
        'opens_accessory', // socket/switch faceplate, luminaire canopy
        'touches_conductors', // only ever after isolation (see isolateFirst)
        'live_measurement', // probes on live parts
        'works_at_height',
      ]),
    )
    .default([]),
  /** For 'measure': what to read, and what result means what. */
  measurement: z
    .object({
      kind: MeasurementKind,
      instrument: z.string(),
      expected: z.string(), // "≈ 230 V", "≥ 1 MΩ"
    })
    .optional(),
  requires: Competence,
  isolateFirst: z.boolean().default(false), // switch off + lock + verify dead before starting
})
export type DiagnosisStep = z.infer<typeof DiagnosisStep>
