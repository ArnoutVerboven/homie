# Roadmap

## M0 Foundations (this branch)
- [x] Twin schema, topology, safety policy, playbooks (tested)
- [x] 3D viewer with rooms, components, schematic circuits, health, fault pins
- [x] Fault reporting, diagnosis flow with step cards and isolation checklist (demo playbook)
- [x] `diagnoseStep` (Gemini on Vertex, Quick/Thorough) and `extractEvidence` functions
- [x] Firestore/Storage rules, Terraform (bootstrap + main, one project), CI/deploy/infra workflows
- [x] Manual editing: add/move/delete points, circuit guess, undo/redo, saved locally + cloud sync
- [ ] Owner setup (docs/setup.md, ~15 min from a phone) and first deploy
- [ ] Safety review by a certified electrician

## M1 Accounts and persistence
- Sign-in (e-mail link, Google), create a site, members and invitations (incl. electrician role)
- Twin, faults and diagnoses in Firestore; offline cache; i18n NL/FR/EN
- Firestore rules tests with the emulator

## M2 Onboarding pipeline
- Uploads → `extractEvidence` → fragments; `assembleTwin` merge with confirmation cards
- Floor plan → rooms; grid sketch editor; place points by tapping in 3D
- Guided circuit-mapping walk; extraction evals on real Belgian documents

## M3 Diagnosis in production
- Real transport, photo answers in steps (the model reads the photo), voice input
- Diagnosis evals with simulated users; audit review tooling; hand-over PDF / share link
- Electrician hand-over and partner routing

## M4 Live twin
- P1 meter integration (consumption, voltage, outage timestamps) as diagnosis evidence
- iOS RoomPlan companion for geometry; smart-breaker / energy-monitor integrations
- Performance: trim three.js bundle, instanced markers for large sites
