# Fix timed drug effects that never wear off

## Objective

Make `durationMs` on interventions physiologically meaningful: a timed drug effect (e.g. a
metaraminol or adrenaline bolus) should decay/reverse when its duration expires, instead of
permanently raising vitals. Benefits every learner: drug pharmacology currently reads as
"one dose fixes BP forever", which is exactly the mental model a teaching tool must not build.

## Rationale

In `engine/physiology.ts` (~lines 399–415), an `ActiveEffect` queued for an intervention with
`durationMs > 0` applies its `intervention.effect` delta **exactly once** when onset crosses
(`onsetProgress >= 1`), and when `remainingMs <= 0` the effect is simply spliced out of
`activeEffects` — the delta is never reversed. So `hrDelta: 15` from adrenaline, or
`nibpDelta: { sys: 20 }` from a fluid bolus, persists for the rest of the case. `durationMs`
only gates the onset code path; it has no physiological meaning.

A second latent bug in the same loop: the iteration is capped at `maxEffects = 20`
(`for (let i = 0; i < this.activeEffects.length && i < maxEffects; i++)`). If more than 20
effects are ever simultaneously active, effects at index ≥ 20 are never advanced — their
`remainingMs` never decrements, so they never fire onset and never get spliced. They leak
permanently and silently. Both bugs live in the same effect-lifecycle code and should be
fixed together.

Cost of leaving as-is: scenarios that depend on re-dosing (anaphylaxis, haemorrhagic shock)
are clinically wrong, and the rubric/debrief rewards a single dose as definitive management.

## Proposed solution

1. Model timed effects as **reversible contributions**: when an `ActiveEffect` with
   `durationMs > 0` expires, apply the inverse of its delta fields (`hrDelta`, `spo2Delta`,
   `nibpDelta`, etc.). Absolute-set fields (e.g. `ecgRhythm`) are *not* reversed — only
   `*Delta` fields, which are the additive contributions. Optionally add a short linear
   wash-out (e.g. reverse over the final 20% of duration) so vitals don't step-change; a
   simple instant reversal is acceptable for a first pass since drift smoothing already
   softens steps.
2. Remove the `maxEffects` iteration cap and instead cap on **push**: if
   `activeEffects.length >= MAX_ACTIVE_EFFECTS` when queueing, drop the oldest expired-first
   or reject with an event. Always iterate the full array (it is tiny).
3. Extract the effect-advancing block out of `tick()` into a private
   `advanceEffects(deltaMs)` method so the lifecycle is unit-testable in isolation
   (`tick()` is currently a ~125-line method; this is the first slice of decomposing it).

## Implementation steps

1. Read `engine/physiology.ts` (`tick()`, the `activeEffects` loop, `applyIntervention`) and
   `engine/interventions.ts` (`PatientModifier`, `applyModifier`) to confirm current shapes.
2. Add a helper `invertModifierDeltas(modifier: PatientModifier): PatientModifier` in
   `engine/interventions.ts` that returns a modifier with all `*Delta` fields negated and all
   absolute/baseline fields stripped. Unit-test it directly.
3. In `engine/physiology.ts`, extract `advanceEffects(deltaMs: number)` from `tick()`:
   - onset crossing applies `effect` (unchanged behaviour);
   - expiry (`remainingMs <= 0`) applies `invertModifierDeltas(effect)` via `applyModifier`
     **before** splicing, only for effects whose onset actually fired;
   - remove the `i < maxEffects` loop bound; enforce the cap at queue time in
     `applyIntervention` instead (named constant `MAX_ACTIVE_EFFECTS`).
4. Audit `engine/interventions.ts` for interventions whose current tuning implicitly relied
   on permanent deltas (vasopressors, fluid bolus, blood transfusion) and retune
   `durationMs`/effect sizes so scenarios still resolve. Run
   `engine/scenarios/scenarios.integration.test.ts` to catch scenario-path regressions and
   adjust scenario baselines if needed (scenario content changes go through the
   `CONTRIBUTING.md` clinical checklist).
5. Add engine tests in `engine/physiology.test.ts`:
   - a timed effect raises HR at onset and HR returns to the drift trajectory after expiry;
   - an effect that expires while another is active only reverses its own contribution;
   - queuing beyond `MAX_ACTIVE_EFFECTS` doesn't starve or leak effects (all queued effects
     eventually fire and expire).

## Affected files/components

- `engine/physiology.ts` (effect lifecycle in `tick()`, `applyIntervention`)
- `engine/interventions.ts` (`invertModifierDeltas`, effect tuning, `MAX_ACTIVE_EFFECTS`)
- `engine/physiology.test.ts` (new lifecycle tests)
- `engine/scenarios/scenarios.integration.test.ts` (regression verification)
- Possibly `scenarios/*.md` retuning if resolve paths depended on permanent deltas

## Acceptance criteria

- For an intervention with `durationMs > 0` and a `hrDelta`, HR rises after `onsetMs` and
  returns to the scenario drift baseline (within drift-rate tolerance) after `durationMs`.
- Absolute fields set by effects (e.g. rhythm changes) are not auto-reverted.
- No iteration cap: a test with 25 simultaneous effects shows all 25 advance and expire.
- All existing engine + scenario integration tests pass (with documented retuning where
  clinically justified).
- `docs/current-state.md` and `docs/architecture.md` updated to describe reversible timed
  effects.

## Complexity estimate

**M** — one engine subsystem plus retuning ripple into intervention constants and possibly
scenario content; needs new tests; ~1–3 days.

## Risks / dependencies

- Retuning risk: scenarios that currently resolve because a single bolus permanently fixes
  BP may start failing; each affected scenario needs clinical re-review per
  `CONTRIBUTING.md`.
- Interacts with the drift system: reversal must write deltas to `state`, not to
  `driftBaseline`, to preserve the documented "drugs persist on top of the drift trajectory"
  invariant (`docs/architecture.md`, Drift baselines section).
- No hard dependencies; lands independently of other plans.
