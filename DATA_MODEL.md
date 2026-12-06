# Data model

Source of truth: `src/domain/model.ts` (zod). Summary:

- **Site**: supply (phases, main fuse, earthing TT/TN), levels, rooms, components, circuits,
  measurements. Coordinates in metres on the plan, z up from the level's floor.
- **Room**: polygon footprint, kind, `wet` flag (30 mA and zone rules).
- **Component**: kind (supply, protection, final points, fixed loads, energy assets), position,
  `parentId` (protection tree: breaker → RCD → main switch → panel), `circuitId` (final points),
  protection spec (rating, curve, IΔn, RCD type), attributes, **health**, **provenance**.
- **Circuit**: label as on the panel, protective device, cable, ordered points, dedicated flag,
  `routeConfidence` (documented vs inferred route), health, provenance.
- **Measurement**: kind (earth/insulation resistance, RCD trip time, voltages, …), target, source
  (keuring, user, P1 meter, electrician), date.
- **Provenance**: source (keuring, single_line, floor_plan, panel_photo, room_scan,
  circuit_mapping, user, ai_inferred), confidence 0-1, evidence ids.
- **Fault**: symptom, description, pin/components, photos, status.
- **DiagnosisStep**: kind, instructions, targets, hazards, measurement spec, required competence,
  isolateFirst.

## Firestore layout

| Path | Written by | Notes |
| --- | --- | --- |
| `users/{uid}` | user (not `competenceVerified`) | locale, declared competence |
| `sites/{siteId}` | owner/editor | `members: {uid: owner\|editor\|viewer\|electrician}`, `twin: Site` |
| `sites/{siteId}/faults/{id}` | members | |
| `sites/{siteId}/evidence/{id}` | editor creates; function writes `fragment`, `status` | upload registry |
| `sites/{siteId}/diagnoses/{id}` (+ `steps/{n}`) | functions only | audit trail |
| `usage/{key}_{day}` | functions only | daily limits, TTL `expireAt` |

Storage: `sites/{siteId}/evidence/{file}` in the `<project>-evidence` bucket.
