# AI design

Status: draft, 2026-12. Living document.

"AI-native" here means the product is built around model capabilities, not a chat box bolted on:
the twin is *built* by models reading evidence, *maintained* by the agent recording what it learns,
and *used* by an agent that runs the fault-finding procedure with the user. Deterministic code
keeps the parts that must never be probabilistic: the safety policy, the data model, the limits.

## 1. Where models are used

| Job | Model call | Why a model |
| --- | --- | --- |
| Read panel photos, single-line diagrams, position plans, keuring reports | `extractEvidence`: one Gemini call per upload, JSON schema output (`src/domain/extraction.ts`) | Handwritten labels, Dutch/French abbreviations, symbols, varied layouts |
| Merge fragments into a twin | deterministic merge first; the model only to propose resolutions for conflicts the user then confirms (M2) | Conflicts are rare and need judgment; the merge itself must be reproducible |
| Diagnose a fault | `diagnoseStep`: agent loop with tools over the twin | Adapting a fault-finding procedure to the site and to free-text answers |
| Explain the installation ("why does the bathroom have its own RCD?") | same agent, read-only tools (M3) | – |
| Watch live data (P1 meter) for anomalies | later: rules first, model to explain | – |

Models (`src/ai/models.ts`, same setup as Moe's Garden): **Quick** (`gemini-3.5-flash-lite`,
default, cheap) and **Thorough** (`gemini-3.5-pro`, falling back to `gemini-3.6-flash` and
`gemini-3.5-flash` when a model is unavailable), chosen per diagnosis in the app. Extraction uses
Thorough. Vertex location `global` (`VERTEX_LOCATION` param). Thinking is on and its summaries
stream to the UI; Gemini's thought signatures are kept on their parts and sent back unchanged.

Access and cost (`aiConfig/global`, edit it in the Firestore console):

| Field | Default | Meaning |
| --- | --- | --- |
| `enabled` | true | Admin switch for all AI; the server sets it to false when the budget is reached |
| `budgetEur` | 10 | Monthly AI budget; spend is summed in `aiSpend/{YYYY-MM}` from token counts |
| `allAccounts` | false | AI for every signed-in account instead of only `allowlist/{email}` |
| `models`, `prices` | `MODELS`, `DEFAULT_PRICES` | Override the model list or EUR per million tokens |

Above this sits the project-wide hard cap (ADR-011, `budgetGuard`): AI off at 90 % of the
project budget, billing unlinked at 100 %.

Why Vertex AI: same GCP bill and budget alerts, auth by the function's service account (no key
to store or rotate), Google's DPA.

## 2. The diagnosis loop

```
Browser (src/ai/agent.ts)                       diagnoseStep (functions/src/index.ts)
─────────────────────────                       ─────────────────────────────────────
contents + twin + fault ────────────────────►   auth, allowlist, budget, limits
                                                verified competence (users/{uid})
                                                system = rules + site summary + playbook
                                                stream Gemini ──► text/thinking chunks ──► UI
◄─────────── content + verdicts per step ───    vet every propose_step (src/domain/safety.ts)
                                                write audit record
run tools:
  get_items / what_goes_dead   → twin
  focus_view                   → 3D camera
  set_health                   → twin (+ shown on the model)
  propose_step                 → step card; waits for the human (minutes)
  conclude                     → conclusion + hand-over
functionResponses ──────────────────────────►   next step
```

The loop is in the browser because `propose_step` waits for a person to walk to the panel and
come back. Each server call is one bounded model step (120 s timeout). The browser stores the
model content exactly as returned (thought signatures included) and sends it back unchanged.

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
2. `extractEvidence` (Firestore trigger) sends the image/PDF to Gemini with the extraction
   prompt and the `Extraction` schema (`responseJsonSchema` from zod, validated again: flat, nullable fields, per-fact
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
  under `diagnoses/{uid}_{id}/steps` for review and for building evals from real cases.
- **Cost**: every step records tokens and an EUR estimate (audit record and `aiSpend`). Gemini's
  implicit caching applies to the repeated system prompt and history.
