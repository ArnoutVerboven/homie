/**
 * What the extraction models return per piece of evidence: a fragment of the twin, every fact
 * with its own confidence. Kept flat and record-free so it maps 1:1 onto Claude structured
 * outputs; `assemble.ts` merges fragments into a Site.
 */
import { z } from 'zod'
import { ComponentKind, MeasurementKind, RoomKind } from './model'

export const ExtractedDevice = z.object({
  ref: z.string().describe('Label as written ("A3", "Q1"), or position like "row 2, slot 4" when unlabelled'),
  kind: z.enum(['main_switch', 'rcd', 'breaker', 'rcbo', 'surge_protector', 'other']),
  ratingA: z.number().nullable(),
  curve: z.enum(['B', 'C', 'D']).nullable(),
  sensitivitymA: z.number().nullable(),
  rcdType: z.enum(['AC', 'A', 'F', 'B']).nullable(),
  poles: z.number().nullable(),
  brand: z.string().nullable(),
  upstreamRef: z.string().nullable().describe('The RCD/main switch feeding it, when visible from wiring or the diagram'),
  circuitName: z.string().nullable().describe('Written label: "keuken", "verlichting gelijkvloers"…'),
  condition: z.string().nullable().describe('Visible damage, heat marks, missing covers; null when fine'),
  confidence: z.number().describe('0-1'),
})

export const ExtractedCircuit = z.object({
  label: z.string(),
  name: z.string(),
  deviceRef: z.string(),
  cableCrossSectionMm2: z.number().nullable(),
  cableType: z.string().nullable(),
  points: z.array(
    z.object({
      kind: ComponentKind,
      label: z.string(),
      room: z.string().nullable(),
      count: z.number().describe('Single-line diagrams group identical points: "4 sockets"'),
    }),
  ),
  confidence: z.number(),
})

export const ExtractedRoom = z.object({
  name: z.string(),
  kind: RoomKind,
  level: z.string().describe('"ground floor", "first floor", "basement"…'),
  widthM: z.number().nullable(),
  depthM: z.number().nullable(),
  /** Polygon in metres when the plan is to scale; null otherwise. */
  polygon: z.array(z.array(z.number())).nullable(),
  confidence: z.number(),
})

export const ExtractedMeasurement = z.object({
  kind: MeasurementKind,
  value: z.number(),
  unit: z.string(),
  target: z.string().describe('Circuit label, device ref or "installation"'),
  date: z.string().nullable(),
})

export const Extraction = z.object({
  documentKind: z.enum(['keuring_report', 'single_line_diagram', 'floor_plan', 'panel_photo', 'point_photo', 'unknown']),
  summary: z.string(),
  devices: z.array(ExtractedDevice),
  circuits: z.array(ExtractedCircuit),
  rooms: z.array(ExtractedRoom),
  measurements: z.array(ExtractedMeasurement),
  /** Keuring infractions or visible hazards: each becomes a warning on the twin. */
  issues: z.array(z.object({ description: z.string(), target: z.string().nullable(), severity: z.enum(['info', 'warning', 'danger']) })),
  /** What a human should confirm before this is trusted (unreadable label, conflicting numbers). */
  needsConfirmation: z.array(z.string()),
})
export type Extraction = z.infer<typeof Extraction>
