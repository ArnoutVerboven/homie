# What electricians use as input, and what onboarding should ask for

Status: research note, 2026-12. Verify the regulatory details with an accredited inspection body
before relying on them in product copy.

## Short answers

| Question | Answer |
| --- | --- |
| Do electricians use wiring plans? | Yes when they exist. In Belgium the AREI requires every residential installation to have a **single-line diagram** (eendraadschema) and a **position plan** (situatieschema), checked at the inspection. They are the first thing a good electrician asks for. They are often out of date after renovations. |
| Plans of the house too? | Only as a background for the position plan. For *diagnosis* the electrician needs the **logical** picture (which points are on which breaker, in what order, behind which RCD) far more than the geometry. For a 3D twin a coarse room layout is enough. |
| Do they just walk around and look? | When there are no documents: yes, a **survey**. Look at the panel, walk every room counting points, then **map circuits**: switch breakers off one at a time and find what went dead (socket tester or a breaker finder). Then measure: earth resistance, insulation per circuit, RCD trip tests. |
| Picture of the distribution board? | Yes, it's the single most informative input. Electricians already triage remotely from panel photos: device types and ratings, RCD sensitivity and type, labels, age/brand, heat marks, missing covers. |
| Do they know where cables run in the walls? | Rarely. They rely on conventions (cables run straight vertically/horizontally from points), cable detectors before drilling, and the order of points on a circuit. The twin therefore draws routes as **schematic and dashed** unless documented. |

## The Belgian document set (AREI/RGIE)

1. **Eendraadschema / schéma unifilaire**: the tree from the supply: main switch, 300 mA general
   RCD, 30 mA RCD(s) for wet rooms and the washing machine/dryer/dishwasher, each breaker with
   rating, cable type and cross-section, and the number and kind of points per circuit.
   Typical constraints the model can check: max 8 single or double sockets per circuit, 16 A on
   1.5 mm² / 20 A on 2.5 mm², dedicated circuits for big appliances.
2. **Situatieschema / plan de position**: floor plans with standard symbols for every socket,
   switch, light and appliance, each annotated with its circuit (e.g. "A3").
3. **Keuringsverslag / rapport de contrôle**: inspection by an accredited body. Contains
   measurements (earth resistance, insulation resistance, RCD tests) and listed infractions.
   Required for new installations, after significant changes, and at a house sale (the buyer must
   then fix infractions within a deadline and have it re-inspected).

A large share of Belgian homes therefore *has* the three documents somewhere, often as a sleeve
next to the panel. That makes the onboarding cheaper here than in most markets: we start from
documents and verify, instead of reconstructing from nothing.

## What a survey looks like without documents

1. **Panel**: photograph, identify devices, read labels, check the earth bar and the main earth
   conductor, look for heat discolouration.
2. **Walk-through**: per room, count and locate sockets, switches, lights, fixed appliances; note
   wet-room zones (bathroom).
3. **Circuit mapping**: one breaker off at a time, test every point, write down membership.
   A breaker finder (transmitter in the socket, receiver at the panel) speeds it up.
4. **Measurements** (skilled person only): earth resistance, insulation resistance per circuit at
   500 V DC, protective conductor continuity, RCD trip time/current, loop impedance.
5. **Write up** the single-line diagram and position plan.

Steps 1-3 are doable by a homeowner with guidance. That is the core of our onboarding. Step 4
stays with electricians (or comes from the keuring report).

## Recommended onboarding funnel

Ordered by information per minute of the customer's time. Implemented as data in
`src/onboarding/evidence.ts`.

| # | Input | Required | What the AI extracts | Without it |
| - | --- | --- | --- | --- |
| 0 | Address, house type, build year, last renovation | yes | Priors: pre-1981 wiring, likely earthing (TT in Belgium), typical layout | – |
| 1 | **Panel photos** (door open, cover on) | yes | Devices, ratings, RCD type/sensitivity, labels, condition | – |
| 2 | Single-line diagram | no | Full circuit list with cross-sections and point counts | circuit mapping (6) |
| 3 | Position plan or any floor plan | no | Rooms + point positions with circuit labels | room scan (4) or sketch |
| 4 | Room scan (phone) | no | Geometry; points tapped/photographed during the walk | extruded floor plan or a grid sketch |
| 5 | Keuring report | no | Measurements, infractions → warnings | "unverified installation" + suggestion to inspect |
| 6 | **Circuit-mapping walk** | no, strongly encouraged | Verified point ↔ breaker links; wrong labels | links stay "inferred" (dashed) |
| 7 | P1 port of the digital meter | no | Live consumption, voltage, outage timestamps | – |

### How the twin gets built

```
uploads ──► extractEvidence (Claude, structured output per document) ──► fragments
                                                                          │
           circuit-mapping answers ─────────────────────────────────────►│
                                                                          ▼
                                    assembleTwin: deterministic merge (doc > photo > inferred),
                                    conflicts → "please confirm" cards, provenance + confidence
                                                                          ▼
                                    Site (DATA_MODEL.md) ──► 3D viewer, diagnosis agent
```

Every fact keeps its provenance and confidence, so the UI can show what is verified and what is a
guess, and the diagnosis agent can ask to verify before relying on a guess.

### Geometry options

| Option | Effort | Quality | Notes |
| --- | --- | --- | --- |
| Apple RoomPlan (LiDAR iPhone/iPad Pro) | 5-10 min | walls, doors, windows to a few cm | Native iOS only (not available to web apps); a small companion app or App Clip uploads the captured room as JSON/USDZ |
| Floor plan image → AI | 1 min | room polygons when the plan is to scale | Works on the web today; scale from a known dimension |
| Grid sketch in the app | 5 min | rough boxes | Fallback; good enough for "where is it" |
| Video photogrammetry | 5 min + server time | good meshes, heavy | Later; more than diagnosis needs |

Recommendation: start with floor plan + sketch on the web (M2), add an iOS RoomPlan companion
when the funnel shows geometry is the drop-off point.

### What else is relevant for detecting and diagnosing issues

Model these in the twin (they are in `ComponentKind`):

- **Supply side**: grid connection, meter (with P1), main switch, earthing (electrode + earth bar;
  TT systems make earth resistance central), surge protection.
- **Protection**: RCDs (300 mA general, 30 mA wet rooms; type AC vs A matters with modern
  electronics), breakers/RCBOs with curve and rating.
- **Final circuits**: sockets, switches, lights, junction boxes (common hidden failure point).
- **Fixed loads**: oven, hob, washing machine, dryer, dishwasher, boiler, heat pump.
- **Energy assets**: PV inverter, home battery, EV charger: frequent sources of nuisance RCD trips
  and of overloaded circuits.
- **Context**: wet rooms and outdoor points (moisture-related trips after rain), installation age,
  past measurements and infractions.
