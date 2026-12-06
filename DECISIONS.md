# Decisions (ADRs)

## ADR-001 Firebase on GCP, two projects (superseded by ADR-008)
Same stack as Moe's Garden (known, cheap at low scale, Terraform + keyless deploys already proven).
Separate `homie-staging` and `homie-prod` projects: customer home data never shares a project with
test builds; prod deploys need a reviewer (GitHub environment `production`).

## ADR-002 Claude on Vertex AI (superseded by ADR-009)
Billing, auth (service account), EU processing and DPA come from GCP. Diagnosis needs strong
multi-step reasoning with tools; extraction needs reading handwriting and symbols in photos/PDFs.
Model and region are function params; the SDK refusal-fallback middleware handles refusals.

## ADR-003 Agent loop in the browser, safety policy on both sides
Steps wait on a human for minutes; a server loop would hold functions open. The server owns the
system prompt, tools, limits and the safety verdicts, and keeps an audit record of every step.

## ADR-004 Safety as deterministic code
Competence floor from declared hazards (AREI BA1/BA4/BA5), forced isolation, emergency symptoms
never diagnosed. The model cannot lower a requirement. Verified competence only.

## ADR-005 Logical topology first, geometry second
Diagnosis depends on which points sit on which breaker/RCD, not on cable routes. Routes are drawn
as schematic and dashed unless documented. Geometry can be coarse.

## ADR-006 Provenance and confidence on every fact
Twins are assembled from imperfect evidence. Every element records where it came from and how sure
we are; the UI and the agent treat inferred facts as hypotheses to verify.

## ADR-007 Identity Platform instead of an allow-list (superseded by ADR-008)
Open sign-up, e-mail link, MFA (required later for electricians and staff), blocking functions.

## ADR-008 One project, Google sign-in, allowlist, twin in the browser (2026-12)
For the first months simplicity beats separation: one project created by `infra/setup.sh` from
Cloud Shell (a phone is enough), GitHub repository variables instead of environments, Google
sign-in switched on in the console, AI only for `allowlist/{email}` (as Moe's Garden). The twin
lives in the browser (localStorage, undo history) and is mirrored to `sites/{uid}` as JSON text
when signed in; every `diagnoseStep` request carries the twin and the fault, so the AI works
without a cloud twin. The safety policy never depends on that client data (hazards + verified
competence only). Revisit before the first paying customer: a separate prod project, Identity
Platform, server-owned twins.

## ADR-009 Gemini on Vertex AI, Quick/Thorough toggle (2026-12)
Cheap first: Quick (`gemini-3.5-flash-lite`) by default, Thorough (`gemini-3.5-pro`, fallbacks)
per diagnosis, same model list, prices and `aiConfig/global` switch/budget as Moe's Garden. The
server keeps Gemini's thought signatures, re-vets every `propose_step` and stops AI when the
monthly budget is reached. Extraction uses the Thorough model with a JSON schema from zod.

## ADR-010 Manual editing as pure functions with snapshot undo (2026-12)
werf's rules, smaller: pick an item, tap where it goes, no dialogs, snap to walls (not a grid),
one undo step per edit. Edits are pure `Site → Site` functions (`src/domain/edit.ts`, tested);
the store keeps up to 50 snapshots. A guessed circuit is marked as a guess (confidence < 1) until
the user picks one.

## ADR-011 Hard spending cap (2026-12)
Google Cloud has no built-in spending cap, and budgets only alert. The project budget (€25 by
default, `BUDGET_EUR`) publishes its spend to the `budget-alerts` topic; `budgetGuard` switches AI
off at 90 % and unlinks billing from the project at 100 %, which stops every paid service. Its
own service account can do nothing else. Spend data lags a few hours, so the stop is late, not
exact; the in-flight exposure in that window is bounded by: AI only for allow-listed accounts
(diagnosis and uploads), the €10 AI budget, 400 steps per user and 80 extractions per day,
functions at most 2 instances × 10 requests, and writes/uploads only for allow-listed accounts
(`tests/rules.test.mjs`). To recover: raise the budget first, then relink billing. Not done
yet: Vertex AI per-minute quota caps (the exact quota names need checking in a real project).
