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

- **Vital-field descriptor table refactor** (`plans/vital-field-descriptor-table.md`): collapse the
  4–6-way hand-enumerated vital-field duplication (`applyModifier`/`applyDrift`/`applySnap`/
  `applyBaseline`/predicate `var`/alarm `rawValue`) into one `VITAL_FIELDS` descriptor table so
  "add a vital" is a one-place change. Pure refactor — behaviour must stay byte-identical (the
  ~300-test suite is the safety net). Deferred from the 2026-07-05 plan-execution pass: it is
  maintainability-only (no user-facing change) and best done as a focused mechanical pass.

- Add UI-level automated tests — Vitest currently only covers `engine/**` and `server/**`; UI
  correctness relies on Playwright E2E plus manual testing.

## Low priority

- Model additional PRD-listed monitor parameters not yet in `engine/patient.ts`: CVP depth, BIS,
  neuromuscular monitoring, cardiac output, ICP, EEG, ventilator loops.

## Ideas

- Native iOS build of the physiology engine, per the PRD's original platform target.
- Educator-facing scenario configuration UI (avoid hand-editing Markdown for simple cases).
- Pause/rewind/replay tooling beyond the current post-scenario debrief timeline.
