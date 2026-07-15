# Backlog

Prioritised backlog. Move an item to `tasks/active.md` when work starts on it; append completed
context to `docs/decisions.md` if the work involved a significant design choice.

## High priority

- Close remaining gaps from `docs/reviews/2026-06-11-simgas-deep-dive-review.md` not yet covered
  by the 2026-06 reliability hardening pass (re-diff the review against `docs/current-state.md`).
- **Drift-baseline recompute semantics + scenario re-authoring** (deferred half of
  `plans/fix-drift-baseline-release-semantics.md`): switch phase entry from merge to
  recompute-from-scratch so omitted baseline fields revert to the scenario's initial value, then
  re-author the baseline-less phases across all 15 scenarios to make each intended trajectory
  explicit. **Clinical content — needs CONTRIBUTING.md clinical review.** The MAP-recompute fix
  from that plan already shipped (see `docs/decisions.md` 2026-07-05).

## Medium priority

- Design-tokens — finish the migration (remainder of
  `plans/design-tokens-and-styling-consolidation.md`): the `:root` token block + shared
  `.btn/.btn--primary/.btn--danger` classes shipped and the debrief footer buttons were migrated.
  Still to do: migrate the remaining inline-style-heavy files (ScenarioCreator ~122 sites,
  MonitorSettings, TrainerView, SessionErrorScreen) to tokens/classes, tokenize the repeated hex
  in `ui/index.css`, and add an ESLint guard (`no-restricted-syntax` on hex string literals in
  `ui/` JSX) once the literals are gone. Visual-regression-sensitive — do per-file with
  screenshot comparison.
- Unify debrief visibility (deferred half of `plans/unify-debrief-views.md`): replace the three
  divergent dismiss state machines (SimulationView keys by scenario id; TraineeView by
  session_summary object identity; TrainerView by a {summary, open} tuple + debrief_open) with one
  `useDebriefVisibility(runKey, groupOpen?)` hook returning {isOpen, dismiss, reopen}. May need a
  stable run id on session_summary. The shared DebriefLayout (the markup dedup) already shipped;
  the 3 visibility machines currently work, so this is a consistency/robustness follow-up.
- UI render-performance — structural pass (deferred half of
  `plans/ui-render-performance-pass.md`): split SimulationBridge into stable-commands +
  fast-state contexts, scope solo vs remote providers to their screens (so a remote session
  doesn't run the solo AlarmsProvider's timers), and gate canvas rAF on visibility
  (document.hidden / debrief open). Best done WITH `client-routing-and-session-recovery` (same
  provider tree). Note: the build does not run React Compiler (plain vite `react()`), but
  eslint-plugin-react-hooks v7 lints for compiler-compatibility — manual memoization must be
  written so the compiler could preserve it (no memo across early returns). Component-level
  memoization (NumericTile, Monitor derivations, RemoteDebrief markdown) already shipped.
- Solo mobile polish: extract the trainee bottom-tray into a shared component and reuse it for
  solo (slide-over interventions) instead of the current vertical stack, and add a Playwright
  mobile device-profile project to CI. The core responsive layout (solo usable on phones, no
  horizontal scroll, mobile E2E) already shipped (plans/solo-mode-mobile-responsiveness.md).

- **Vital-field descriptor table refactor** (`plans/vital-field-descriptor-table.md`): collapse the
  4–6-way hand-enumerated vital-field duplication (`applyModifier`/`applyDrift`/`applySnap`/
  `applyBaseline`/predicate `var`/alarm `rawValue`) into one `VITAL_FIELDS` descriptor table so
  "add a vital" is a one-place change. Pure refactor — behaviour must stay byte-identical (the
  ~300-test suite is the safety net). Deferred from the 2026-07-05 plan-execution pass: it is
  maintainability-only (no user-facing change) and best done as a focused mechanical pass.

- Expand UI component-test coverage — the jsdom + Testing Library harness is now in place
  (`ui/**/*.test.tsx`, seed tests for NumericTile/SessionErrorScreen/RubricReport/RightPanel, see
  `docs/decisions.md`/`AGENTS.md`). Broaden coverage to more components and add UI coverage
  thresholds once the suite is substantial.

## Low priority

- Model additional PRD-listed monitor parameters not yet in `engine/patient.ts`: CVP depth, BIS,
  neuromuscular monitoring, cardiac output, ICP, EEG, ventilator loops.

## Ideas

- Native iOS build of the physiology engine, per the PRD's original platform target.
- Educator-facing scenario configuration UI (avoid hand-editing Markdown for simple cases).
- Pause/rewind/replay tooling beyond the current post-scenario debrief timeline.
