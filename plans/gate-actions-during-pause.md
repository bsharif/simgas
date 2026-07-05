# Gate interventions and manual breaths while paused (and fix wall-clock debounce)

## Objective

Make pause actually pause the simulation: no drug dosing, no intervention recording, and no
manual-bag physiology changes while `paused` is true. Also move the manual-breath debounce
from wall-clock to sim-clock so time-scaled runs behave correctly. Protects the integrity of
the rubric timeline that trainers rely on in debriefs.

## Rationale

Two related timing bugs in `engine/physiology.ts`:

1. `applyIntervention` (~line 206) and `setManualVentilation`/`applyManualBreath`
   (~lines 267–314) check only `this._phase === 'running'`, never `this._paused`. While
   paused, a user can still dose drugs (recorded into `interventionEvents` with a frozen
   `atSec`), and manual breaths still mutate `state.spo2`/`state.etco2` directly. A "paused"
   sim that changes physiology and logs actions corrupts the debrief rubric
   (time-to-critical-action becomes wrong) and breaks trainer trust in trainer-trainee mode,
   where pause is an explicit teaching control (`pause`/`resume` protocol messages).
2. The manual-breath debounce (~lines 274–278) uses `this.runtime.now()` (wall clock) while
   everything else uses `elapsedMs` (sim clock). Under `timeScale > 1` (used by demos and
   the fast-forward E2E), a "600 ms" debounce is 600 ms of *wall* time — e.g. only 60 ms of
   sim time at 10×, letting breaths stack unrealistically; across a pause it also desyncs.

## Proposed solution

Introduce a single private guard, e.g. `get isInteractive(): boolean` returning
`this._phase === 'running' && !this._paused`, and use it as the early-return condition in
`applyIntervention`, `setManualVentilation`, and `applyManualBreath`. Rejected-while-paused
actions should be silent no-ops at the engine level (the UI already disables controls when
it knows about pause; the engine guard is the invariant). Change the breath debounce to
compare against `this.elapsedMs` instead of `runtime.now()`.

## Implementation steps

1. Read `engine/physiology.ts` — pause handling in `tick()`, `pause()`/`resume()`,
   `applyIntervention`, `setManualVentilation`, `applyManualBreath`.
2. Add the `isInteractive` guard; early-return from all three entry points when false.
   Confirm `updateMachineSettings` should also be gated (it mutates state and logs an event)
   — gate it for consistency unless a scenario/trainer flow depends on paused setting
   changes; if trainers must retain override powers while paused, note that trainer
   `override` messages go through a different path (`SimulationSession`) and remain allowed.
3. Replace the wall-clock debounce in `applyManualBreath` with a sim-clock comparison
   (`this.elapsedMs - lastBreathAtMs >= BREATH_DEBOUNCE_MS`).
4. Tests in `engine/physiology.test.ts`:
   - pausing then calling `applyIntervention` records no intervention event and changes no
     state; resuming restores normal behaviour;
   - manual breaths while paused move no gas and log nothing;
   - with `timeScale: 10`, two breaths 100 ms of sim-time apart are debounced, and breaths
     600 ms of sim-time apart both land.
5. Check `server/SimulationSession.ts` handlers (`intervene`, `set_manual_ventilation`)
   don't assume the engine accepted the action — they currently broadcast after calling the
   engine; verify a paused no-op doesn't broadcast a phantom action (add a server test if it
   does).

## Affected files/components

- `engine/physiology.ts` (guards + debounce)
- `engine/physiology.test.ts` (new tests)
- `server/SimulationSession.ts` / `server/SimulationSession.test.ts` (verify paused-action
  handling over the wire)

## Acceptance criteria

- While paused: no intervention events recorded, no dose ledger changes, no vitals changes
  from bagging, in both solo and trainer-trainee mode.
- Debounce window is invariant in sim-time across `timeScale` values.
- Existing pause-clock tests still pass; new tests cover the gated entry points.
- `docs/current-state.md` updated (pause now fully gates actions).

## Complexity estimate

**S** — a guard + a clock swap in one file plus tests; under a day.

## Risks / dependencies

- Decide the trainer-override question explicitly (step 2) — if trainers expect to stage
  state while paused, only learner-facing entry points should be gated. Record the choice in
  `docs/decisions.md`.
- The fast-forward E2E (`e2e/solo.spec.ts`) uses time scaling; re-run to confirm the
  sim-clock debounce doesn't change its behaviour.
