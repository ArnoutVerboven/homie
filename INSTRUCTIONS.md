# Product brief

Homie gives every home a living digital twin of its electrical installation and uses it to help
people detect, diagnose and resolve electrical problems, safely.

## Users

- **Homeowner / tenant (BA1)**: something tripped, a socket is dead, the lights flicker. Wants to
  know what is wrong, fix what is safe to fix, and give an electrician a precise brief otherwise.
- **Instructed person (BA4)** and **electrician (BA5)**: use the same twin with more steps
  unlocked; electricians receive hand-overs and can be invited to a site.

Launch market: Belgium (AREI/RGIE, Dutch/French/English).

## Core features

1. **Interactive 3D twin**: rooms as transparent waymarker volumes (simplified building frame),
   electrical components highlighted and colour-coded: supply (grid connection, digital meter,
   main switch, earthing), protection (RCDs, breakers, surge protection), final circuits
   (sockets, switches, lights, junction boxes), fixed loads and energy assets (PV, battery, EV
   charger, heat pump). Circuits as schematic routes from the panel; health and confidence visible.
2. **Onboarding that builds the twin automatically** from panel photos, the single-line diagram,
   the position plan, the inspection report, a room scan and a guided circuit-mapping walk
   (docs/research/onboarding-inputs.md).
3. **Report faults on the map**: tap a component or drop a pin, pick the symptom, add details or
   photos. Emergency symptoms get safety instructions, not a diagnosis.
4. **Diagnose and resolve end to end**: the agent asks, makes the user operate/observe/measure
   one step at a time, narrows down to the circuit and the point or appliance, confirms, then
   guides the repair or produces a hand-over for an electrician. Steps beyond the user's
   competence are blocked by policy.

## Principles

- Safety is deterministic code with tests; the model proposes, the policy disposes.
- Every fact in the twin has provenance and confidence; guesses look like guesses.
- Works offline next to the panel (Firestore offline cache), on a phone, one-handed.
- The twin improves with every diagnosis (health, measurements, corrected links).
