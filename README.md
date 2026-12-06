# Homie

An AI-native digital twin of a home's electrical installation: a 3D model of the site with the
components that matter for finding faults, an onboarding flow that builds the twin from photos
and documents, fault reporting on the map, and a guided diagnosis that works like an electrician
on the phone, within strict, tested safety rules.

- Product brief: [INSTRUCTIONS.md](INSTRUCTIONS.md)
- **Set it up from your phone in ~15 minutes: [docs/setup.md](docs/setup.md)**
- Architecture: [ARCHITECTURE.md](ARCHITECTURE.md) · Data model: [DATA_MODEL.md](DATA_MODEL.md)
- Editing the plan: [docs/editing.md](docs/editing.md) · AI design: [docs/ai.md](docs/ai.md) · Safety model: [docs/safety.md](docs/safety.md)
- Onboarding research (what electricians use): [docs/research/onboarding-inputs.md](docs/research/onboarding-inputs.md)
- Roadmap: [ROADMAP.md](ROADMAP.md) · Decisions: [DECISIONS.md](DECISIONS.md) · Agent notes: [CLAUDE.md](CLAUDE.md)

## Develop

```
pnpm install
npm ci --prefix functions
pnpm dev          # http://localhost:5173, demo mode (sample house, playbook diagnosis)
pnpm check        # typecheck + unit tests
pnpm build
```

With a Firebase web config in `.env` (see `.env.example`) the app uses the real backend;
`VITE_USE_EMULATORS=1` plus `pnpm emulators` runs everything locally.
