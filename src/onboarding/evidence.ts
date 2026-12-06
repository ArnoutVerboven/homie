/**
 * What onboarding asks for, in order of value per minute of the customer's time
 * (docs/research/onboarding-inputs.md). Each input says what the extraction pipeline gets from it
 * and what to do when the customer does not have it.
 */
import type { EvidenceKind } from '@/ai/protocol'

export type EvidenceSpec = {
  kind: EvidenceKind | 'circuit_mapping' | 'p1_meter'
  title: string
  ask: string
  yields: string[]
  ifMissing: string
  minutes: number
  required: boolean
}

export const EVIDENCE: EvidenceSpec[] = [
  {
    kind: 'panel_photo',
    title: 'Photos of the distribution board',
    ask: 'Open the panel door (not the cover) and take one straight photo of each row, plus a close-up of any labels inside the door.',
    yields: ['Main switch, RCDs (300/30 mA, type AC/A), breakers and ratings', 'Circuit labels (A1, A2…)', 'Visible damage, scorch marks, missing blanks'],
    ifMissing: 'Required: it is the backbone of the twin.',
    minutes: 2,
    required: true,
  },
  {
    kind: 'single_line_diagram',
    title: 'Single-line diagram (eendraadschema)',
    ask: 'A photo or PDF of the diagram, usually in a sleeve near the panel or with the house papers.',
    yields: ['Every circuit with breaker, RCD, cable cross-section', 'Number and type of points per circuit', 'Dedicated circuits (oven, hob, washing machine…)'],
    ifMissing: 'Fine: the circuit-mapping walk below rebuilds it.',
    minutes: 1,
    required: false,
  },
  {
    kind: 'floor_plan',
    title: 'Position plan (situatieschema) or any floor plan',
    ask: 'The electrical position plan if you have it; otherwise an architect’s plan or estate-agent floor plan.',
    yields: ['Rooms and their sizes', 'Where each socket, switch and light is, with its circuit label (position plan)'],
    ifMissing: 'Use the room scan instead.',
    minutes: 1,
    required: false,
  },
  {
    kind: 'room_scan',
    title: 'Room scan with your phone',
    ask: 'Walk each room with the phone camera (LiDAR on recent iPhones/iPads gives exact geometry). Pause at every socket, switch and light.',
    yields: ['Room geometry for the 3D frame', 'Positions of points', 'Appliances on fixed connections'],
    ifMissing: 'We extrude the floor plan, or you sketch rooms on a grid.',
    minutes: 10,
    required: false,
  },
  {
    kind: 'keuring_report',
    title: 'Latest inspection report (keuringsverslag)',
    ask: 'The PDF or a photo of every page. Required at a house sale in Belgium, so most homes have one.',
    yields: ['Earth resistance, insulation resistance, RCD tests', 'Listed infractions to fix', 'Date: how old the measurements are'],
    ifMissing: 'We mark the installation as unverified and suggest an inspection.',
    minutes: 1,
    required: false,
  },
  {
    kind: 'circuit_mapping',
    title: 'Circuit-mapping walk (what electricians do)',
    ask: 'The app switches you through the breakers one at a time: switch off A3, walk the house, tap everything that went dead.',
    yields: ['Which points belong to which breaker, verified', 'Wrong or missing labels on the panel'],
    ifMissing: 'Do it whenever you have 20 minutes; the twin shows unverified links as dashed.',
    minutes: 20,
    required: false,
  },
  {
    kind: 'p1_meter',
    title: 'Connect your digital meter (optional)',
    ask: 'Plug a P1 dongle into the digital meter and link it.',
    yields: ['Live consumption and injection', 'Voltage per phase', 'Trips and outages with timestamps, for diagnosis'],
    ifMissing: 'Diagnosis works without it.',
    minutes: 5,
    required: false,
  },
]
