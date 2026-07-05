# Define and fix drift-baseline release semantics (sticky baselines, MAP recompute)

## Objective

Give scenario authors predictable drift semantics: entering a phase should establish that
phase's full drift picture, rather than silently inheriting leftover targets from earlier
phases. Also stop the automatic MAP recomputation from overwriting intentionally snapped or
drifting MAP values.

## Rationale

Two related issues in how modifiers merge into drift state:

1. **Sticky baselines.** `applyModifier`'s baseline merge (`engine/interventions.ts`
   ~lines 123–137) only ever *writes* fields into `state.scenarioBaseline` /
   `state.driftBaseline`; nothing clears them. Once any phase sets `baseline.hr`, that drift
   target persists into every later phase that omits `hr`. Combined with the interpreter's
   "last matching `enter_when` wins" phase selection (`engine/scenarios/dsl/interpret.ts`),
   an author who omits a field in a later phase silently keeps the previous phase's
   trajectory. This is invisible in the YAML, undocumented, and will produce
   wrong-but-plausible physiology that clinical reviewers may not catch.
2. **MAP recompute.** `engine/interventions.ts` (~lines 89–100, and the drift path around
   ~230–232) force-recomputes MAP as `dia + (sys − dia)/3` on every call where an nibp
   modifier/baseline is present without `map`. A scenario snapping a specific MAP (e.g.
   narrow-pulse-pressure shock) has it overwritten on the next tick.

## Proposed solution

Make phase entry **recompute the drift baseline from scratch**: when the interpreter enters
a phase, build the new `scenarioBaseline` from that phase's `baseline` block alone (plus the
scenario's initial baseline as the fallback for omitted fields), instead of merging into the
accumulated map. This gives authors a simple rule: *"a phase's baseline block, plus the
scenario's starting vitals for anything you omit, is the complete drift picture."*
Alternatively, if holding previous targets is deemed the desired authoring model, keep the
merge and document it prominently — but the recompute model is strongly preferred because it
matches what the YAML visually says.

For MAP: only auto-derive MAP when sys or dia actually changed in this call *and* no
explicit MAP target exists (modifier, snap, or drift baseline). Treat an explicitly set MAP
as first-class until the next explicit change.

## Implementation steps

1. Read `engine/interventions.ts` (`applyModifier`, `applyDrift`, the nibp/MAP block) and
   `engine/scenarios/dsl/interpret.ts` (`selectActivePhase`, phase-entry modifier emission).
2. In the interpreter, on phase entry, emit a baseline modifier representing the *complete*
   new drift picture: phase baseline fields, backfilled from the scenario's initial
   baseline for omitted fields. Add an explicit reset path in `applyModifier` (e.g. a
   `baselineReplace` flag or a dedicated function) so the engine can distinguish "replace
   drift picture" (phase entry) from "adjust one target" (drug/intervention baselines).
3. Fix the MAP derivation per above; make explicit MAP sticky.
4. Update every scenario in `scenarios/` that (accidentally or deliberately) relied on
   inherited baselines — run `engine/scenarios/scenarios.integration.test.ts` and
   `npm run lint:scenarios`, inspect failures, and restore intended trajectories by adding
   the omitted fields explicitly to phase baselines. This is scenario content change →
   clinical checklist per `CONTRIBUTING.md`.
5. Document the rule in `docs/architecture.md` (Drift baselines section) and in whatever
   authoring reference scenario authors read (`CONTRIBUTING.md`).
6. Tests: engine test asserting a phase transition that omits `hr` returns HR toward the
   scenario's initial baseline (not the previous phase's target); a test that a snapped MAP
   survives subsequent drift ticks; interpreter test for the full-picture modifier on phase
   entry.

## Affected files/components

- `engine/interventions.ts` (`applyModifier`, `applyDrift`, MAP block)
- `engine/scenarios/dsl/interpret.ts` (phase-entry baseline emission)
- `engine/patient.ts` (if a `baselineReplace` concept needs a type)
- `scenarios/*.md` (explicit baselines where inheritance was load-bearing)
- `engine/scenarios/scenarios.integration.test.ts`, `engine/physiology.test.ts` /
  `engine/interventions.test.ts`
- `docs/architecture.md`, `CONTRIBUTING.md`

## Acceptance criteria

- Entering a phase whose baseline omits a field drifts that field toward the scenario's
  initial value, not the previous phase's target (covered by a test).
- A scenario-snapped MAP is not overwritten by the auto-derivation on later ticks (test).
- All 15 built-in scenarios still pass their integration success/failure paths, with any
  content changes clinically reviewed.
- Authoring semantics documented in `docs/architecture.md` and `CONTRIBUTING.md`;
  decision recorded in `docs/decisions.md`.

## Complexity estimate

**M** — small code change but semantics ripple through all 15 scenarios and need clinical
re-verification; ~2–3 days.

## Risks / dependencies

- Highest-risk step is scenario retuning: inherited baselines may be silently load-bearing
  in multi-phase scenarios (anaphylaxis untreated→recovery chains). The integration test
  suite is the safety net; review diffs scenario-by-scenario.
- Should land **before** `vital-field-descriptor-table.md` refactors the same functions, or
  after — not concurrently (same code, merge conflicts).
