# Split RightPanel into focused modules

## Objective

Decompose the 527-line `RightPanel.tsx` — which currently bundles static drug-label data,
machine-control specs, a full subcomponent, cooldown logic, and the tabbed intervention
grid + event log — into focused modules so the app's primary interaction surface is
navigable, testable, and safe to extend.

## Rationale

`ui/components/RightPanel/RightPanel.tsx` mixes at least five concerns:

- the static syringe-label data table (~lines 30–112) — pure data;
- machine-control specs (~lines 128–185) — pure config;
- the `MachinePanel` subcomponent (~lines 187–301) — a full component defined inline;
- cooldown formatting/derivation (~lines 303–315) — pure logic (partially tested elsewhere);
- the tabbed intervention grid and event log (~lines 403–520).

Every intervention-UI change (new drug, new panel grouping — an explicit extension point in
`docs/architecture.md`) means editing this one file. Pure data/config trapped inside a
component file can't be imported by tests or future features (e.g. the scenario creator
listing available interventions, or a printable drug reference). This also unlocks the
memoization work in `ui-render-performance-pass.md` (smaller units memoize cleanly).

## Proposed solution

Mechanical extraction within `ui/components/RightPanel/`:

- `syringeLabels.ts` — the label data table (pure data + types);
- `machineControls.ts` — control specs (pure config);
- `MachinePanel.tsx` — the subcomponent;
- `cooldowns.ts` — `describeCooldown` + related derivation (pure, unit-test it);
- `RightPanel.tsx` — the tabbed shell, intervention grid, event log (consider a further
  `EventLog.tsx` split if it stays over ~250 lines).

No behavioural changes; imports only.

## Implementation steps

1. Read `RightPanel.tsx` fully; confirm the block boundaries and any hidden coupling
   (shared closures over context values).
2. Extract the two pure modules first (data, config) — zero risk; commit.
3. Extract `MachinePanel.tsx` and `cooldowns.ts`; add unit tests for cooldown formatting
   (pure functions, node environment suffices).
4. Optional `EventLog.tsx` split per the size guideline.
5. Verify: `npm run lint && npm run typecheck && npm test`; E2E solo spec exercises the
   panel.

## Affected files/components

- `ui/components/RightPanel/RightPanel.tsx` (shrinks)
- new: `syringeLabels.ts`, `machineControls.ts`, `MachinePanel.tsx`, `cooldowns.ts`
  (+ `cooldowns.test.ts`), optionally `EventLog.tsx`

## Acceptance criteria

- `RightPanel.tsx` contains only the shell/grid/log composition (guideline: under ~250
  lines).
- Static data and cooldown logic importable and unit-tested independently of React.
- No visual or behavioural diff (E2E passes; manual spot-check of all tabs).

## Complexity estimate

**S** — mechanical extraction with a small test addition; under a day.

## Risks / dependencies

- Do before or together with the `RightPanel` memoization in
  `ui-render-performance-pass.md` (same file; sequencing avoids conflicts — this plan
  first is the natural order).
