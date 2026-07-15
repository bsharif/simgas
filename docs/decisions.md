# Decisions

ADR-style log. Always append a new entry; never edit or remove prior ones (correct a stale
decision by adding a new entry that supersedes it, with a note pointing back).

## 2026-05 — Engine stays framework-free (portable to Swift)

**Decision**: `engine/` has no React, no DOM, no globals beyond
`requestAnimationFrame`/`performance.now`. `ui/` imports from `engine/`, never the reverse.

**Reasoning**: The PRD's eventual target is a native iOS app. Keeping the physiology simulation
pure TypeScript with no framework coupling means the simulation logic can be ported to Swift
without a rewrite of the domain model.

**Alternatives considered**: Building the engine directly against React state/hooks — rejected
because it would tie simulation logic to the web platform.

**Consequences**: All engine-DOM/React bridging lives in `ui/context/SimulationContext.tsx`.
Adding a UI-only concern (e.g. a browser API) to the engine is a deliberate violation of the
architecture and should be avoided.

## 2026-05 — Scenarios authored as Markdown + YAML, not TypeScript

**Decision**: Scenarios are `.md` files with YAML frontmatter (declarative phase machine) and a
markdown debrief body, parsed by a custom DSL in `engine/scenarios/dsl/` (hand-rolled predicate
tokenizer/parser, not an external expression-language library).

**Reasoning**: Educators/clinicians need to author and review scenarios without writing code.
`npm run lint:scenarios` gives them fast feedback (predicate syntax, reference validity,
reachability) without needing a TypeScript toolchain.

**Alternatives considered**: Scenarios as TypeScript modules — rejected as a barrier to
non-developer authors and clinical reviewers.

**Consequences**: The DSL (`schema.ts`, `predicate.ts`, `parse.ts`, `interpret.ts`) is a
maintenance surface in its own right; extending scenario capability means extending the DSL, not
just writing more TypeScript.

## 2026-06-11 — Trainer-trainee terminal state bypasses the routine broadcast throttle

**Decision**: Routine state broadcasts are throttled to 10 Hz, but terminal scenario states
(resolved/failed) and command-driven changes force an immediate broadcast
(`forceBroadcastState`), bypassing the throttle.

**Reasoning**: A deep-dive review (`docs/reviews/2026-06-11-simgas-deep-dive-review.md`) found
that the final resolve/fail snap could land inside the 10 Hz throttle window, letting a trainee
see the terminal phase before the final vitals — desynchronizing what trainer and trainee saw at
the moment a case ended, and undermining debrief accuracy.

**Alternatives considered**: Increasing the broadcast rate globally — rejected as unnecessary
bandwidth/CPU cost for routine ticks when only terminal/command transitions are time-critical.

**Consequences**: Any new server-driven state transition that trainees must see immediately
(not just routine vitals) needs to go through `forceBroadcastState`, not the throttled path.

## 2026-06 — Scenario completion requires a rubric-scored action bundle, not a single trigger

**Decision**: Scenarios define `critical_actions`, `supporting_actions`, and `dangerous_actions`
in frontmatter; `engine/rubric.ts` classifies each as done/late/missed (or performed/avoided) and
computes time-to-first-critical-action, rather than resolving on one intervention.

**Reasoning**: The same deep-dive review found that "magic button" resolution (one correct action
ends the scenario) trains an incomplete mental model of crisis management. A rubric layer lets
scenarios require a clinically coherent bundle and penalize/flag harmful actions.

**Alternatives considered**: Keeping single-trigger resolution and relying on the debrief text
alone to teach the full bundle — rejected as too passive; the review found this insufficient for
exam-mode scoring.

**Consequences**: Every scenario PR now needs rubric fields populated and reviewed against the
clinical checklist in `CONTRIBUTING.md`; `scripts/lint-scenarios.ts` validates rubric action id
references.

## 2026-07-05 — Session lifecycle hardening: cleanup interval, pause-on-empty, error guarding

**Decision**: The server now schedules a periodic cleanup interval (every 30 s) that reaps expired
sessions, calling `SimulationSession.teardown()` to stop engines and cancel tick timers. When the
last client disconnects from a running room, the engine is paused (tick loop stays alive but
returns immediately, costing near-zero CPU); on the first reconnect, the engine resumes. The
WebSocket message handler is wrapped in try/catch, mapping the max-sessions throw to `server_full`
and unexpected throws to `internal_error`. Sockets already bound to a session are rejected with
`already_connected` if they attempt a second `create_session`/`join_session`/`reconnect`.

**Reasoning**: The server had four related lifecycle defects: `SessionManager.cleanup()` was
never invoked, abandoned rooms ticked forever, the 100-session cap threw uncaught, and a second
`create_session` on one socket orphaned the first room. Without these fixes the server was
guaranteed to degrade over uptime — sessions accumulated monotonically and engines consumed CPU
indefinitely.

**Alternatives considered**: Destroying the engine entirely on room-empty (stop + nullify
reference) rather than pausing — rejected because reconnect must resume the in-progress case
cleanly without re-creating the engine state from serialized snapshots. Increasing the session
cap beyond 100 — deferred; the cap is intentionally conservative for a teaching tool but can be
raised if needed.

**Consequences**: `SessionManager.cleanup()` now calls `session.teardown()` before deleting;
`teardown()` is the single path for engine stop + reference nullification, called from both
cleanup and `end_session`. The pause-on-empty behavior is specific to fully-empty rooms (no
connected clients); a room with even one client ticks normally. New error codes `server_full`,
`already_connected`, and `internal_error` are part of the WebSocket protocol.

## 2026-07-05 — Pause fully gates learner-facing actions; manual-breath debounce on sim clock

**Decision**: A single engine guard `isInteractive` (`_phase === 'running' && !_paused`) now
gates the three learner-facing physiology entry points — `applyIntervention`,
`updateMachineSettings`, and `setManualVentilation`. While paused (or not running) these are
silent no-ops: no dose recorded, no dose-ledger change, no vitals mutation from bagging. The
manual-breath debounce now compares against `elapsedMs` (sim clock) instead of `runtime.now()`
(wall clock).

**Reasoning**: Pause is an explicit teaching control in trainer-trainee mode. Previously a paused
sim still accepted dosing and manual breaths, corrupting the debrief rubric timeline
(time-to-critical-action) and breaking trainer trust. The wall-clock debounce also meant a "600 ms"
window was only 60 ms of sim time under `timeScale: 10` (demos, fast-forward E2E), letting breaths
stack unrealistically.

**Trainer override is intentionally NOT gated**: trainer `override` (stage/target vitals) flows
through `SimulationSession.trainerOverride` + the engine `modifierHook`, a separate path from the
gated learner entry points. Trainers keep the ability to stage state while paused; only
learner-facing actions are frozen.

**Consequences**: `updateMachineSettings` now requires a running, unpaused engine (it previously had
no phase guard); this matches every real call site (solo monitor and the server
`update_machine_settings` handler only fire during a running case). Existing manual-breath tests
were rewritten to advance the sim clock via ticks rather than `fake.setNow()`.

## 2026-07-05 — Explicit clinical alarm severity bands (replacing the 15%-of-threshold rule)

**Decision**: Alarm severity (cyan/yellow/red) is now an explicit per-numeric band lookup in
`engine/alarms.ts` (`SEVERITY_BANDS`), replacing the old `gap > |threshold| * 0.15` heuristic.
Chosen bands (low/high → severity), reviewed against Philips IntelliVue adult default alarm limits:

- **HR** (bpm): cyan <50 or >120, yellow <45 or >130, red <30 or >150 (0 = asystole → red).
- **SpO₂** (%): yellow <92, red <85 (no cyan band — hypoxia is not "advisory").
- **ETCO₂** (kPa): yellow <4.0 or >6.5, red <2.0 or >8.0.
- **RR** (/min): yellow <8 or >35, red <5 or >40.
- **Temp** (°C): yellow <35.5 or >38.5, red <34 or >40 (MH teaching range 39–40 now yellow).
- **ART MAP** (mmHg): yellow <65 or >180, red <50.
- Un-banded numerics (CVP, BIS, …) fall back to the user-configurable alarmLo/alarmHi → yellow.

**Reasoning**: The 15%-of-threshold rule was dimensionally meaningless on offset scales — SpO₂ 88
and temp 39.5°C rated as advisory cyan, under-prioritising exactly the hypoxia/hyperthermia alarms
the simulator exists to teach. Bands are hard-coded clinical constants (not tied to the editable
alarmLo/alarmHi) because severity is a clinical property, not a user preference.

**CLINICAL REVIEW REQUIRED**: These limits are clinical content and need sign-off per the
CONTRIBUTING.md clinical checklist before they should be treated as authoritative teaching values.

**Consequences**: Scenarios tuned to the old (broken) severities may now escalate alarm audio
earlier/louder; the two-minute alarm mute remains as a fallback. `AlarmPriority` and `detectAlarms`
signatures are unchanged, so the audio-escalation pipeline and CSS severity classes are unaffected.

## 2026-07-05 — NIBP MAP no longer auto-recomputed every tick; drift-recompute semantics deferred

**Decision (shipped)**: `applyDrift` now re-derives MAP (`dia + (sys − dia)/3`) only on ticks where
sys or dia actually changed, or drifts toward an explicit `baseline.nibp.map` when set. An
explicitly-set/snapped MAP (e.g. narrow-pulse-pressure shock) is preserved instead of being
overwritten every tick.

**Decision (deferred)**: The larger half of plans/fix-drift-baseline-release-semantics.md —
making phase entry **recompute** the drift baseline from scratch (so a phase that omits a field
reverts to the scenario's initial value instead of inheriting the previous phase's target) — is
**deferred**. A prototype passed all 48 integration tests (terminal conditions are largely
time-based), but most scenarios have far more phases than baseline blocks, so dozens of
baseline-less phases currently rely on inheritance. Switching to recompute without re-authoring
those phases would display clinically-wrong intermediate vitals (e.g. healthy vitals mid-collapse).

**Reasoning**: Re-authoring the inherited baselines correctly is clinical content requiring review
per CONTRIBUTING.md; it should not be shipped unreviewed. The MAP fix is isolated and
behavior-preserving, so it ships now. Tracked in `tasks/backlog.md`.
