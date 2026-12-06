# Editing the plan

Status: 2026-12. Code: `src/domain/edit.ts` (pure, tested in `edit.test.ts`), `src/edit/EditPanel.tsx`,
`src/app/store.ts`. Decision: ADR-010. Inspired by werf's direct manipulation.

## How it works for the user

1. **Edit** tab. A bar over the model shows what you can add: socket, switch, light, appliance,
   junction box, EV charger, PV inverter.
2. Tap one, then tap in a room. You stay in "add" mode, so three sockets are three taps;
   **Done** or Escape stops.
3. Tap any item: rename it, pick its circuit, **Move** (then tap the new spot) or **Delete**.
4. ↶ / ↷ (Ctrl+Z, Ctrl+Shift+Z) undo and redo everything. Keys: M = move, Delete, Escape.

The upper floor in the way? Untick it in the level list.

## Rules

- **Snap to the building, not a grid.** Wall items (socket, switch, EV charger, inverter) land
  on the nearest wall within 0.6 m of the tap; lights and junction boxes on the ceiling;
  appliances on the floor. Heights are typical Belgian mounting heights (socket 0.3 m, switch
  1.1 m).
- **The room is the one you tapped in**, also when the item sits on a shared wall.
- **Circuit guess**: a shared circuit of the same class (lighting or sockets) already serving
  that room, else that floor. A guess has confidence 0.6 and is shown as "guessed, please
  check"; picking a circuit sets it to 1. Dedicated appliances get no guess.
- Panel devices (breakers, RCDs, main switch) are not edited here; they come from onboarding.
- Every edit is one undo step (50 kept). The plan is saved on the device immediately and synced
  to the cloud when signed in (newest wins).

## Later

Drag to move on desktop, add rooms and walls, edit panel devices, multi-select.
