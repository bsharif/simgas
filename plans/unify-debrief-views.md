# Unify the solo and remote debrief views behind one layout component

## Objective

Collapse the ~70%-duplicated `DebriefView` (solo) and `RemoteDebrief` (remote) into a shared
presentational `DebriefLayout` fed by thin data adapters, and replace the three divergent
hand-rolled "has the user dismissed this debrief" state machines with one tested hook. The
debrief is the educational core of the product; today every improvement to it must be made
twice and its visibility logic differs subtly per view.

## Rationale

- `ui/components/Debrief/DebriefView.tsx` (199 lines) and
  `ui/components/Debrief/RemoteDebrief.tsx` (192 lines) share near-identical markup: dialog
  chrome, outcome badge, learning objectives, `RubricReport`, `VitalsTimeline`, markdown
  body, footer buttons (compare `DebriefView.tsx` ~31–98 with `RemoteDebrief.tsx` ~37–109).
  They diverge only in data source (`engine.*` vs `session_summary`) and the trainer-only
  sections (action attribution, notes).
- Debrief open/dismiss state is implemented three different ways: solo keys dismissal by
  scenario id (`ui/pages/SimulationView.tsx` ~19–20); the trainee keys it by
  `sessionSummary` **object identity** (`ui/remote/TraineeView.tsx` ~20, 25); the trainer
  uses a `{summary, open}` tuple plus the group `debrief_open` broadcast
  (`ui/remote/TrainerView.tsx` ~35–37). Three clever-but-different state machines are a
  standing source of "debrief won't reopen"/"debrief reopens unexpectedly" bugs.

## Proposed solution

- Extract `DebriefLayout` — a pure presentational component taking normalized props:
  `{ outcome, rubricResult, learningObjectives, vitalsHistory, interventionEvents,
  debriefHtml/markdown, extraSections?, footerActions }`. Solo and remote components become
  thin adapters that map `engine` getters / `session_summary` + `scenario_metadata` into
  those props. Trainer-only sections pass through the `extraSections` slot.
- Extract `useDebriefVisibility(runKey: string, groupOpen?: boolean)` returning
  `{ isOpen, dismiss, reopen }`, where `runKey` uniquely identifies a run (scenario id +
  run/start counter for solo; a server-provided run identifier for remote — add one to
  `session_summary` if none exists). Unit-test: dismiss → stays closed; new run → reopens;
  trainer `debrief_open` broadcast → opens even after local dismissal.

## Implementation steps

1. Read both debrief components, `RubricReport`, `VitalsTimeline`, and the three
   visibility call sites to enumerate every divergence (build the prop list from reality,
   not from this plan).
2. Create `ui/components/Debrief/DebriefLayout.tsx`; port `DebriefView` onto it first
   (solo is easier to verify via `e2e/solo.spec.ts`), then `RemoteDebrief`.
3. Create `ui/components/Debrief/useDebriefVisibility.ts` with unit tests; migrate
   `SimulationView`, `TraineeView`, `TrainerView` to it. If remote runs lack a stable run
   identifier, add one to `session_summary` in `shared/protocol.ts` +
   `server/SimulationSession.ts` (tiny protocol addition; document in `docs/api.md`).
4. Memoize markdown rendering and history extraction inside `DebriefLayout` (overlaps
   with `ui-render-performance-pass.md` — whichever lands second inherits it done).
5. Verify both E2E debrief flows (`e2e/solo.spec.ts`, `e2e/room.spec.ts`) pass; add an E2E
   step for "dismiss debrief, trainer reopens for group" if not already covered.

## Affected files/components

- `ui/components/Debrief/DebriefView.tsx`, `RemoteDebrief.tsx`, new `DebriefLayout.tsx`,
  new `useDebriefVisibility.ts` (+ test)
- `ui/pages/SimulationView.tsx`, `ui/remote/TraineeView.tsx`, `ui/remote/TrainerView.tsx`
- Possibly `shared/protocol.ts`, `server/SimulationSession.ts` (run identifier)
- `e2e/solo.spec.ts`, `e2e/room.spec.ts`

## Acceptance criteria

- One markup source for the debrief; solo and remote render byte-similar structure for the
  shared sections.
- All three views use `useDebriefVisibility`; its unit tests cover dismiss/new-run/group-
  open cases including the trainee "same summary object" trap.
- Both E2E debrief specs pass unchanged (or with intentional, noted diffs).
- A future debrief feature (e.g. new rubric section) requires editing exactly one
  component.

## Complexity estimate

**M** — a careful extraction across five UI files plus a possible one-field protocol
addition; ~1–2 days.

## Risks / dependencies

- The remote debrief renders from serialized summaries while solo reads live engine state —
  the adapter must normalize shapes without hiding real differences (e.g. remote vitals
  history resolution).
- Coordinate with `debrief-modal-focus-management.md` (implement focus handling once, in
  `DebriefLayout`) and `ui-render-performance-pass.md` (memoization) — natural to sequence
  this plan first.
