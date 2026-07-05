# Improvement plans — 2026-07-04 design review

Output of a full senior-engineering design review (engine/DSL, server/protocol, UI,
testing/CI/DX, product docs). Each plan is standalone and implementation-ready; entries are
grouped by category and ordered by impact (highest first) within each group. Complexity:
S ≈ <1 day, M ≈ 1–3 days, L ≈ multi-day/multi-subsystem.

Items already tracked at the same scope in `tasks/backlog.md` (new PRD monitor parameters,
native iOS port, scenario-builder UI) were deliberately not re-packaged; the one overlap —
UI-level automated tests — is included as the concrete execution plan for that backlog item.

## New features

- [prd-launch-scenario-gap-pack.md](prd-launch-scenario-gap-pack.md) — Author the 7–8
  scenarios in the PRD launch list that don't exist yet (circuit disconnection,
  hyperkalaemia, PE, obstetric pack…) as clinically reviewed content. **L**

## Architecture

- [wire-session-cleanup-and-engine-teardown.md](wire-session-cleanup-and-engine-teardown.md)
  — The session reaper is implemented but never scheduled; abandoned rooms tick at ~62 Hz
  forever and the server wedges at the 100-room cap with an uncaught throw. Highest-impact
  server fix. **M**
- [protocol-versioning-and-error-codes.md](protocol-versioning-and-error-codes.md) — Add a
  protocol version handshake (stale cached SPA vs upgraded server) and structured error
  codes so clients can show actionable failures. **M**
- [client-routing-and-session-recovery.md](client-routing-and-session-recovery.md) — Real
  URLs + stored reconnect credentials so a refreshed phone rejoins its live session instead
  of landing in the lobby. **L**

## Security

- [harden-websocket-endpoint.md](harden-websocket-endpoint.md) — `maxPayload` (default is
  100 MiB buffered before validation), origin checks, rate limiting, and caps on the
  unbounded event/action logs. **M**
- [markdown-renderer-adversarial-tests.md](markdown-renderer-adversarial-tests.md) — The
  debrief markdown renderer is XSS-safe today by structure, not by test; pin the invariant
  before links/images ever get added. **S**

## Performance

- [server-tick-and-broadcast-efficiency.md](server-tick-and-broadcast-efficiency.md) — Skip
  server-side waveform generation (computed every tick, never transmitted), serialize each
  broadcast once instead of per-client, and rationalize per-room tick scheduling. **M**
- [ui-render-performance-pass.md](ui-render-performance-pass.md) — The whole
  Monitor + RightPanel subtree re-renders at 5 Hz with zero memoization; solo providers run
  timers during remote sessions; canvases draw while fully occluded. **M**
- [cache-server-scenario-loading.md](cache-server-scenario-loading.md) — Every
  `start_scenario` synchronously re-reads and re-parses all scenario files on the event
  loop, and resolution breaks off-cwd. **S**

## Accessibility

- [accessible-alarm-semantics.md](accessible-alarm-semantics.md) — Alarm priority is
  conveyed by hue + blink rate only; add glyphs (`***`-style) and throttled screen-reader
  announcements. Highest-severity a11y gap for an alarm-driven product. **M**
- [debrief-modal-focus-management.md](debrief-modal-focus-management.md) — Debrief dialogs
  have no focus trap, initial focus, Escape handling, or focus restoration; convert to
  native `<dialog>`. **S**
- [reduced-motion-support.md](reduced-motion-support.md) — No `prefers-reduced-motion`
  handling anywhere; infinite alarm blinking needs a steady-state alternative. **S**

## UI/UX

- [gate-remote-monitor-until-first-state.md](gate-remote-monitor-until-first-state.md) —
  Trainees briefly see a fabricated healthy patient before the first authoritative
  snapshot; show a monitor-standby treatment instead. **S**
- [solo-mode-mobile-responsiveness.md](solo-mode-mobile-responsiveness.md) — Solo mode
  hard-codes a 62%-width desktop split; reuse the trainee view's mobile tray so the
  zero-friction entry point works on phones. **M**

## Code quality / Refactoring

- [unify-debrief-views.md](unify-debrief-views.md) — Solo and remote debriefs are ~70%
  duplicated markup with three divergent hand-rolled dismissal state machines; extract one
  `DebriefLayout` + one tested visibility hook. **M**
- [extract-remote-session-reducer.md](extract-remote-session-reducer.md) — The client half
  of the WS protocol is a ~19-state-hook `onMessage` switch; make it a pure, exhaustively
  tested reducer. **M**
- [extract-scenario-creator-model.md](extract-scenario-creator-model.md) — Split the
  1083-line ScenarioCreator into a pure spec↔form model (round-trip tested against all 15
  scenarios) using the real DSL parser instead of parallel regexes. **M**
- [vital-field-descriptor-table.md](vital-field-descriptor-table.md) — Vital fields are
  hand-enumerated in 4–6 places; a descriptor table makes "add a vital" a one-place change.
  **M**
- [design-tokens-and-styling-consolidation.md](design-tokens-and-styling-consolidation.md)
  — Two parallel styling systems and dozens of duplicated hex literals; introduce CSS
  design tokens + shared button/dialog classes with a lint guard. **M**
- [split-right-panel-module.md](split-right-panel-module.md) — RightPanel bundles static
  drug data, machine-control config, a subcomponent, cooldown logic, and the grid; split
  into focused modules. **S**

## Engine correctness (clinical fidelity)

- [fix-timed-drug-effect-expiry.md](fix-timed-drug-effect-expiry.md) — `durationMs` is
  inert: timed drug effects apply once and never wear off, so one bolus props BP up
  forever; also fixes the silent 20-effect starvation cap. **M**
- [fix-alarm-severity-bands.md](fix-alarm-severity-bands.md) — The 15%-of-threshold
  severity heuristic is dimensionally wrong: SpO₂ 88 and temp 39.5 °C rate as advisory
  cyan. Replace with explicit clinical bands. **M**
- [gate-actions-during-pause.md](gate-actions-during-pause.md) — Dosing and manual breaths
  still work (and corrupt the rubric timeline) while paused; breath debounce runs on wall
  clock under time scaling. **S**
- [fix-drift-baseline-release-semantics.md](fix-drift-baseline-release-semantics.md) —
  Drift targets are sticky across phases (omitted fields silently inherit old
  trajectories) and auto-derived MAP overwrites snapped values. **M**

## Scenario DSL / authoring

- [harden-predicate-parser-and-author-errors.md](harden-predicate-parser-and-author-errors.md)
  — Negative numbers unsupported, `1.2.3` parses silently as `1.2`, errors lack carets,
  durations are seconds-only, and unknown variables explode mid-run instead of at load.
  **M**

## Testing

- [ui-component-test-infrastructure.md](ui-component-test-infrastructure.md) — Stand up
  jsdom + Testing Library as a second Vitest project with seed component tests (the
  concrete plan for the existing backlog item). **M**
- [enforce-coverage-thresholds-in-ci.md](enforce-coverage-thresholds-in-ci.md) — Coverage
  is collected but never run in CI and has no thresholds; ratchet-enforce `engine/` and
  `server/`. **S**
- [deflake-server-socket-tests.md](deflake-server-socket-tests.md) — Replace wall-clock
  deadlines and 1 ms busy-polls in the real-socket tests with event-driven waits. **S**

## Developer experience / Documentation

- [fix-dev-workflow-and-readme.md](fix-dev-workflow-and-readme.md) — `npm run dev` yields a
  half-working app, the README still tells deployers to use Supabase (realtime shipped as a
  Node WS server long ago), the command table is incomplete, and pre-commit skips scenario
  lint. **S**
- [ci-node-matrix-and-production-smoke.md](ci-node-matrix-and-production-smoke.md) — CI
  never boots the built server bundle (`smoke:production` exists but is unused); Node
  versions are inconsistent (types v24, runtime v20, no `engines`/`.nvmrc`). **S**

## Technical debt / Repo hygiene

- [repo-hygiene-buildinfo-and-binaries.md](repo-hygiene-buildinfo-and-binaries.md) —
  `tsconfig.server.tsbuildinfo` is committed (missing `tsBuildInfoFile` override) and a
  2.7 MB unreferenced PDF sits in the repo root. **S**

## Suggested sequencing notes

- **Land first (independent, high value, small):** markdown adversarial tests, repo
  hygiene, dev-workflow/README, coverage enforcement, deflake socket tests.
- **Server track:** session lifecycle → websocket hardening → scenario cache →
  tick/broadcast efficiency → protocol versioning.
- **Engine track:** effect expiry + pause gating + alarm bands (bug fixes) → drift
  semantics → descriptor-table refactor (after the fixes, same files).
- **UI track:** component test infra → remote reducer → debrief unification (+ focus
  management inside it) → render performance → routing/session recovery (largest; scope
  providers to routes while there).
