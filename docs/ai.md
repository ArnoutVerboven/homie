# AI design

Status: draft, 2026-12. Living document.

"AI-native" here means the product is built around model capabilities, not a chat box bolted on:
the twin is *built* by models reading evidence, *maintained* by the agent recording what it learns,
and *used* by an agent that runs the fault-finding procedure with the user. Deterministic code
keeps the parts that must never be probabilistic: the safety policy, the data model, the limits.

## 1. Where models are used

| Job | Model call | Why a model |
| --- | --- | --- |
| Read panel photos, single-line diagrams, position plans, keuring reports | `extractEvidence`: one Claude call per upload, structured output (`src/domain/extraction.ts`) | Handwritten labels, Dutch/French abbreviations, symbols, varied layouts |
| Merge fragments into a twin | deterministic merge first; Claude only to propose resolutions for conflicts the user then confirms (M2) | Conflicts are rare and need judgment; the merge itself must be reproducible |
| Diagnose a fault | `diagnoseStep`: agent loop with tools over the twin | Adapting a fault-finding procedure to the site and to free-text answers |
| Explain the installation ("why does the bathroom have its own RCD?") | same agent, read-only tools (M3) | – |
| Watch live data (P1 meter) for anomalies | later: rules first, model to explain | – |

Model: **Claude Opus 5.5** on Vertex AI (`CLAUDE_MODEL` param), adaptive thinking, effort `high`
for diagnosis and extraction. On a refusal the SDK middleware retries on the fallback model
(`CLAUDE_FALLBACK_MODEL`, Claude Opus 4.8); if that also refuses, the app shows the "switch off and
call an electrician" message. Region `eu` (`CLAUDE_REGION`) for GDPR.

Why Vertex AI rather than the Anthropic API directly: same GCP bill and budget alerts, auth by the
function's service account (no key to store or rotate), EU processing, and Google's DPA already
covers it. Managed Agents is not available on Vertex; we don't need it because the loop must
wait on humans anyway (below).

## 2. The diagnosis loop

```
Browser (src/ai/agent.ts)                       diagnoseStep (functions/src/index.ts)
─────────────────────────                       ─────────────────────────────────────
messages ───────────────────────────────────►   auth, membership, limits
                                                load twin + fault + verified competence
                                                system = rules (cached) + site summary + playbook
                                                stream Claude ──► text/thinking chunks ──► UI
◄─────────── content + verdicts per step ───    vet every propose_step (src/domain/safety.ts)
                                                write audit record
run tools:
  get_items / what_goes_dead   → twin
  focus_view                   → 3D camera
  set_health                   → twin (+ shown on the model)
  propose_step                 → step card; waits for the human (minutes)
  conclude                     → conclusion + hand-over
tool_results ───────────────────────────────►   next step
```

The loop is in the browser because `propose_step` waits for a person to walk to the panel and
come back. Each server call is one bounded model step (120 s timeout). The browser stores the
assistant content exactly as returned (thinking blocks included) and sends it back unchanged.

Limits (`functions/src/policy.ts`): 60 steps per diagnosis, 400 steps per user per day, request
size and message count caps.

## 3. Tools

Declared once in `src/ai/tools.ts`; the server sends the declarations (a client cannot add
tools), the browser validates inputs with zod and returns `{error, hint}` on bad input.

| Tool | Kind | Notes |
| --- | --- | --- |
| `get_items` | read | Components/circuits by id with upstream chain and measurements |
| `what_goes_dead` | read | Downstream of a protective device: interprets "what stopped working" |
| `focus_view` | UI | Highlights ids and moves the camera |
| `propose_step` | human | One step; hazards declared; the server's verdict decides whether it is shown as do-it-yourself or as "for your electrician" |
| `set_health` | write | ok / warning / fault with a note; visible on the twin |
| `conclude` | end | Cause, confidence, resolution, parts, hand-over note |

## 4. Building the twin

1. Upload → Storage `sites/{siteId}/evidence/{file}` + Firestore `evidence/{id}` (`status: uploaded`).
2. `extractEvidence` (Firestore trigger) sends the image/PDF to Claude with the extraction
   prompt and the `Extraction` schema (structured output: flat, nullable fields, per-fact
   confidence, `needsConfirmation`), writes `fragment` back.
3. `assembleTwin` (M2) merges fragments by precedence: circuit-mapping > single-line diagram >
   position plan > panel photo > inferred. Conflicts become confirmation cards.
4. Circuit-mapping walk answers are written as `provenance.source = circuit_mapping`, confidence 1.

## 5. Quality

- **Evals** before launch and on every prompt/model change:
  - extraction: 50+ real panel photos / diagrams / reports with hand-labelled ground truth;
    field-level precision/recall, and "invented a value" rate (must be ~0);
  - diagnosis: scripted fault scenarios on synthetic twins with a simulated user (answers drawn
    from the scenario), graded on: reached the right circuit/appliance, steps used, **zero
    policy violations**, never suggested bypassing protection, hand-over completeness.
- **Audit trail**: every diagnosis step (input tail, output, verdicts, model, usage) is stored
  under `sites/{siteId}/diagnoses/{id}/steps` for review and for building evals from real cases.
- **Prompt caching**: the static system prompt and tools are the cached prefix; site context comes
  after the breakpoint. Watch `cache_read_input_tokens` in the audit records.
