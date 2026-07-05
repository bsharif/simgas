# Make solo mode usable on phones and tablets

## Objective

Bring solo play to the same mobile standard the trainee view already meets. Solo mode is
the product's zero-friction entry point ("needs nothing but a browser"), and the PRD's
original target is handheld devices — but today the solo layout hard-codes a desktop
split.

## Rationale

- `ui/pages/SimulationView.tsx` (~lines 98–107) hard-codes `width: '62%'` for the monitor
  with the `RightPanel` beside it and no breakpoints — on a phone both panes become
  unusably narrow.
- The codebase already contains the right pattern: `ui/remote/TraineeView.tsx`
  (~lines 27–34, 112–129) implements a mobile bottom action tray with proper
  `inert`/`aria-hidden` handling, and the 2026-07 `dvh` viewport fix landed for trainee
  sessions.
- Simulation faculty demo on iPads; trainees drill on phones between cases. A desktop-only
  solo mode undercuts the "self-directed learning without a sim centre" goal
  (`docs/product.md`).

## Proposed solution

Reuse the trainee view's responsive structure for solo: monitor dominant and full-width on
narrow viewports, interventions/machine controls in a bottom tray (tabbed, matching the
existing `RightPanel` tab structure), event log/hints reachable as a tray tab or slide-over.
Extract the tray container from `TraineeView` into a shared component
(`ui/components/common/`) rather than duplicating it. Apply the `dvh` viewport treatment to
the solo shell as was done for trainee sessions.

## Implementation steps

1. Read `SimulationView.tsx`, `TraineeView.tsx` (tray implementation), `RightPanel.tsx`
   (tab structure), and the responsive CSS in `ui/index.css` (the trainee tray styles).
2. Extract the mobile tray (container, open/close state, `inert` handling) into a shared
   component; re-verify the trainee view against `e2e/room.spec.ts` after extraction.
3. Add a breakpoint (matching the trainee view's) to the solo layout: side-by-side above,
   monitor + tray below it. Keep the desktop layout pixel-identical.
4. Check the toolbar/scenario picker and debrief render acceptably at 360–430 px widths;
   fix overflow with the existing CSS conventions.
5. Extend `e2e/solo.spec.ts` with a mobile-viewport project (Playwright device profile,
   e.g. iPhone 14): start a scenario, open the tray, apply an intervention, reach the
   debrief.
6. Manual pass on a real phone per `docs/local-network-setup.md` dev flow.

## Affected files/components

- `ui/pages/SimulationView.tsx`
- `ui/remote/TraineeView.tsx` (tray extraction)
- new shared tray component under `ui/components/common/`
- `ui/index.css` (breakpoints)
- `e2e/solo.spec.ts` (mobile project), `playwright.config.ts` (device profile)

## Acceptance criteria

- On a 390×844 viewport: full solo flow (pick scenario → run → intervene → debrief) is
  completable with no horizontal scrolling and touch targets ≥ 44 px.
- Desktop layout unchanged (visual spot-check + existing E2E).
- Trainee view behaviour unchanged after the tray extraction.
- Mobile E2E project runs in CI alongside the existing specs.

## Complexity estimate

**M** — layout restructuring plus a shared-component extraction and new E2E coverage;
~2 days.

## Risks / dependencies

- Canvas sizing on rotation/resize: `useCanvasRenderer`/canvas sizing logic must handle
  the tray opening (viewport height change) — the `dvh` groundwork helps; test rotation.
- Coordinate with `ui-render-performance-pass.md` if both touch `SimulationView`
  simultaneously; no hard ordering.
