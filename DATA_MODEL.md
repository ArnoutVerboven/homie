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
| `sites/{siteId}` | owner/editor | `members: {uid: owner\|editor\|viewer\|electrician}`, `twinJson` (a `Site` as JSON text: Firestore has no nested arrays). For now one site per user, id = uid (ADR-008) |
| `sites/{siteId}/faults/{id}` | members | |
| `sites/{siteId}/evidence/{id}` | allow-listed editor creates (with `uploadedBy` = own uid); function writes `fragment`, `status` | upload registry |
| `diagnoses/{uid}_{id}` (+ `steps/{n}`) | functions only; the user reads their own | audit trail |
| `allowlist/{email}` | admin (console) | who may use AI and write any data (rules) |
| `aiConfig/global` | admin (console); functions switch AI off at the budget | `enabled`, `budgetEur`, `allAccounts`, `models`, `prices` (docs/ai.md) |
| `aiSpend/{YYYY-MM}` | functions only | `costEur` this month |
| `usage/{key}_{day}` | functions only | daily limits, TTL `expireAt` |

Storage: `sites/{siteId}/evidence/{file}` in the `<project>-evidence` bucket.
