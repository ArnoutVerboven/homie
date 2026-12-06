# Decisions (ADRs)

## ADR-001 Firebase on GCP, two projects
Same stack as Moe's Garden (known, cheap at low scale, Terraform + keyless deploys already proven).
Separate `homie-staging` and `homie-prod` projects: customer home data never shares a project with
test builds; prod deploys need a reviewer (GitHub environment `production`).

## ADR-002 Claude on Vertex AI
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

## ADR-007 Identity Platform instead of an allow-list
Open sign-up, e-mail link, MFA (required later for electricians and staff), blocking functions.
