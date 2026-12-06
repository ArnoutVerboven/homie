# Architecture

```
┌──────────────────────────── Browser (Vite + React + TS) ─────────────────────────────┐
│ src/viewer     3D twin (three.js via @react-three/fiber)                             │
│ src/app        shell, zustand store, inspector                                       │
│ src/faults     report on the map            src/onboarding  evidence checklist       │
│ src/diagnosis  step cards, isolation checklist, conclusion                           │
│ src/ai         agent loop + tools (run here), transports (Firebase / demo playbook)  │
│ src/domain     PURE: twin schema (zod), topology, safety policy, playbooks, extraction│
└──────────────┬──────────────────────────────┬────────────────────────────────────────┘
               │ Firestore / Storage SDK      │ httpsCallable(...).stream()
               ▼ (rules: members per site)    ▼ (ID token + App Check)
┌──────────────────────────── Firebase / GCP (europe-west1) ───────────────────────────┐
│ Firestore: users, sites{twin, members}, faults, evidence, diagnoses/steps (audit)    │
│ Storage:   <project>-evidence  (photos, PDFs, scans)                                 │
│ Functions: diagnoseStep (agent step) · extractEvidence (upload → fragment)           │
│ Identity Platform (e-mail link, Google, MFA) · App Check (reCAPTCHA Enterprise)      │
│ Vertex AI: Gemini (Quick / Thorough)                                                 │
└──────────────────────────────────────────────────────────────────────────────────────┘
Terraform (infra/) for one project, first applied by infra/setup.sh. GitHub Actions deploy keylessly.
```

Key choices (details in DECISIONS.md):

- `src/domain` is shared by browser and functions (imported by relative path, bundled by
  esbuild), so the twin schema, the topology and the safety policy are one implementation.
- The agent loop runs in the browser because steps wait on a human; the server runs bounded
  model steps and re-applies the safety policy.
- The twin is one document per site for now (`sites/{id}.twin`, typically < 200 kB). Split into
  sub-collections when large sites or concurrent editing need it.
- Demo mode needs no backend: sample site + deterministic playbook transport.
