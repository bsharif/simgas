# Stand up component-level UI testing (jsdom + Testing Library)

## Objective

Add the missing middle layer of the test pyramid: component render/interaction tests for
`ui/`, between the existing pure-helper unit tests and the two Playwright E2E specs. This
makes the concrete plan for the `tasks/backlog.md` item "Add UI-level automated tests".

## Rationale

- `vite.config.ts` (~lines 15–18) sets Vitest to `environment: 'node'`, with a comment
  admitting "Components are smoke-tested manually for now". There is no jsdom/happy-dom, no
  `@testing-library/react` in devDependencies, and zero `.test.tsx` files.
- The nine existing `ui/` tests all cover pure helpers (markdown, canvas sizing, dose math,
  WebSocketClient, etc.). Every rendering and interaction behaviour — alarm class mapping on
  `NumericTile`, cooldown/disabled states on `RightPanel` buttons, debrief visibility,
  trainer roster rendering — is validated only by two E2E specs (slow, coarse, serial) or by
  hand.
- Several planned changes (accessible alarm semantics, debrief unification, render
  performance) need component-level assertions to be verifiable at all.

## Proposed solution

- Use Vitest **projects** (supported in Vitest 4) in `vite.config.ts`: the existing fast
  `node` project for `engine/**`, `server/**`, and pure `ui/**/*.test.ts`; a new `jsdom`
  project matching `ui/**/*.test.tsx` with a `setupFiles` entry
  (`@testing-library/jest-dom` matchers, canvas mock).
- Add devDependencies: `jsdom`, `@testing-library/react`, `@testing-library/user-event`,
  `@testing-library/jest-dom`. Canvas-based components need a canvas stub
  (`vitest-canvas-mock` or a manual `HTMLCanvasElement.prototype.getContext` stub in setup)
  — monitor canvas *drawing* stays E2E/manual territory; component tests target props/DOM
  semantics, not pixels.
- Seed the suite with high-value tests proving the harness (not exhaustive coverage):
  1. `NumericTile` — value formatting and alarm severity → class/ARIA mapping;
  2. `RightPanel` — an intervention button disables during cooldown and re-enables after
     (fake timers);
  3. `SessionErrorScreen` — error-code → message rendering;
  4. `RubricReport` — done/late/missed rows render from a rubric result fixture.
- Update `AGENTS.md` testing instructions (component tests location + command) and
  `docs/current-state.md` (remove the "UI is not unit-tested" limitation once landed).

## Implementation steps

1. Add devDependencies; configure Vitest projects in `vite.config.ts`; verify `npm test`
   runs both projects and stays fast (node project must not pay jsdom startup).
2. Write the canvas-stub setup file; confirm a trivial `render(<NumericTile …/>)` passes.
3. Implement the four seed tests.
4. Wire into CI (the existing `npm test` step picks them up automatically; confirm in
   `.github/workflows/ci.yml`).
5. Update `AGENTS.md`, `docs/current-state.md`, `tasks/backlog.md` (mark the backlog item
   as in progress/done).

## Affected files/components

- `vite.config.ts` (projects config)
- `package.json` (devDependencies)
- new `ui/test/setup.ts` (or similar)
- new `ui/components/**/*.test.tsx` seed tests
- `AGENTS.md`, `docs/current-state.md`, `tasks/backlog.md`

## Acceptance criteria

- `npm test` runs engine/server/pure-UI tests in node and component tests in jsdom, green
  in CI.
- The four seed component tests exist and meaningfully assert behaviour (not snapshots).
- Engine/server test runtime is not measurably slowed (projects isolate environments).
- Docs updated so contributors know where component tests live and how to write one.

## Complexity estimate

**M** — new infrastructure plus seed tests and doc updates; the config fiddliness (canvas
stubs, projects) is the real cost; ~1–2 days.

## Risks / dependencies

- This overlaps a `tasks/backlog.md` item by design — it is the concrete execution plan
  for it, not a duplicate.
- Canvas-heavy components may need targeted mocking; keep pixel assertions out of scope.
- Several other plans (`accessible-alarm-semantics.md`, `ui-render-performance-pass.md`,
  `unify-debrief-views.md`) want this landed first so their acceptance tests have a home —
  prioritize accordingly.
