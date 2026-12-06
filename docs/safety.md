# Safety model

Status: draft, 2026-12. **Must be reviewed by a certified electrician and checked against the
AREI/RGIE before the first real customer** (setup.md §8).

The product guides people near mains electricity. The model is good at reasoning about faults,
but whether a person may do a step is decided by deterministic, tested code, both in the browser and
on the server.

## 1. Emergency first

Symptoms `smoke_or_sparks`, `burning_smell`, `shock_or_tingle` and `water_contact` never start a
diagnosis (`EMERGENCY_SYMPTOMS`). The app shows the emergency card (keep away, main switch only if
safely reachable, 112 for fire/injury, electrician/grid operator), and `diagnoseStep` refuses
them server-side too. The agent's prompt also tells it to stop and conclude `emergency` if such
signs come up during a diagnosis.

## 2. Competence classes

The AREI distinguishes ordinary persons (BA1), instructed persons (BA4) and skilled persons (BA5).
Every user is BA1 until an admin verifies a certificate and sets `users/{uid}.competenceVerified`
(the rules forbid users from setting it; the server ignores unverified claims).

## 3. Step policy (`src/domain/safety.ts`)

Each proposed step declares **hazards**; the policy derives a minimum competence from them and
takes the stricter of that and the model's own `requires`:

| Hazard / kind | Minimum | Isolation forced |
| --- | --- | --- |
| look, ask, flip a breaker, press the RCD test button, unplug, plug-in socket tester | BA1 | no |
| `opens_accessory` (faceplate of a socket/switch, luminaire canopy) | BA4 | yes |
| `touches_conductors` (always after isolation) | BA4 | yes |
| any `repair` | BA4 | yes |
| `opens_panel` (distribution board cover off) | BA5 | – |
| `live_measurement` | BA5 | – |

A blocked step is still shown, marked "for your electrician", and the model receives
`blocked_by_policy` so it continues with what the user can do or concludes with a hand-over.
The safe isolation procedure (switch off, lock/tag, prove tester, test dead, prove tester) is a
checklist the user must confirm before any step with `isolateFirst`.

Tests (`src/domain/domain.test.ts`, `functions/src/policy.test.ts`) pin these rules, including
"no playbook step understates its hazards" and "a live measurement is blocked for a homeowner
whatever the model claimed".

## 4. Prompt rules (`functions/src/prompt.ts`)

Server-side only: never bypass or bridge protection, never touch the meter/grid operator's
equipment, mention re-inspection after changes, slow down and refer when the user seems unsure.

## 5. Audit

Every model step and its verdicts are stored (`diagnoses/{uid}_{id}/steps`). Retention and access are
part of the privacy policy. Review a sample weekly in the first months; any step that should have
been blocked becomes a policy test and an eval case.

## 6. Review log

| Date | Reviewer | Scope | Outcome |
| --- | --- | --- | --- |
| – | (certified electrician) | safety.ts, playbooks.ts, prompt.ts | pending |
