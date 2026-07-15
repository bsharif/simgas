# Architecture

High-level system design and the invariants that matter when touching the engine, scenario DSL,
or trainer-trainee session code. See `AGENTS.md` for stack/conventions and `docs/product.md` for
what the app does. See `docs/superpowers/specs/2026-05-19-simgas-poc-design.md` for the original
PoC design.

## Overview

```
scenarios/*.md ──parse──▶ engine/scenarios/dsl ──▶ engine/scenarios/index.ts (ALL_SCENARIOS)
                                                          │
ui/ ──useSimulation()──▶ SimulationContext ──owns──▶ engine/physiology.ts (SimulationEngine)
                                                          │
server/SimulationSession.ts ──owns (per room)────────────┘
        │
        ▼ (WebSocket, shared/protocol.ts)
   trainee clients (ui/remote)
```

The strict rule throughout: **`ui/` imports from `engine/`, never the reverse.** The engine has
no React, no DOM, and no globals beyond `requestAnimationFrame`/`performance.now` — it must stay
portable to a future Swift/iOS implementation.

## Engine (`engine/`)

- `patient.ts` — `PatientState` shape, `BUFFER_SIZE` (2048), `NORMAL_RANGES`,
  `createBaselineState()`. `DriftBaseline` also lives here (see "Drift baselines" below).
  Waveforms are stored in four `Float32Array` ring buffers on the state object, with a shared
  `bufferWritePos` cursor.
- `physiology.ts` — `SimulationEngine` class. Owns the rAF tick loop, mutates `state` in place
  each frame, and broadcasts via three pub/sub channels:
  - `subscribe(cb)` — state snapshots. The engine mutates in place; React does `{...s}` to force
    re-renders.
  - `onEvent(cb)` — string event log entries.
  - `onPhaseChange(cb)` — `SimulationPhase` transitions (`idle` / `running` / `resolved` /
    `failed`). UI reads phase from here, not by regex-matching event strings.
  - Each tick (when not paused/terminated): apply `scenario.initialModifiers` once → call
    `scenario.check(elapsedSec, interventions, ctx)` → apply returned modifiers → `applyDrift`
    (skipped on the terminal tick so the resolve/fail snap sticks) → tick `activeEffects` (drug
    onset/duration) → generate `SAMPLES_PER_TICK` waveform samples per buffer → broadcast.
  - On scenario end: broadcast final state once, set phase to resolved/failed, cancel rAF
    (`freeze()`). State stays queryable for the debrief view.
- `interventions.ts` — `INTERVENTIONS` array + `INTERVENTION_MAP` by id. `PatientModifier`
  supports absolute (`hr`), delta (`hrDelta`), and **baseline** (`baseline: { hr, ... }`) fields.
  `applyModifier` is the single place that merges a modifier into state. `applyDrift(state,
  dtSec)` lerps vitals toward `state.driftBaseline` at fixed rates per second.
- `scenario.ts` — `Scenario` interface. A scenario has `initialModifiers`, a `check(elapsed,
  interventions, ctx?)` function returning `{ modifiers, events, resolved, failed }`, and an
  optional `reset()` hook (called by the engine on `start()` so stateful interpreters can clear
  per-run state).
- `scenarios/index.ts` — loads `.md` scenarios via Vite's `import.meta.glob('../../scenarios/*.md',
  { query: '?raw', eager: true })`, parses each through the DSL, exports `ALL_SCENARIOS` +
  `SCENARIO_MAP`. Adding a scenario is a content change (drop a `.md` file), not a code change.
- `scenarios/dsl/` — the scenario DSL:
  - `schema.ts` — Zod schema for `ScenarioSpec`. Strict mode rejects unknown keys.
  - `predicate.ts` — tokenizer + Pratt-style recursive-descent parser for `enter_when` /
    `resolve_when` / `fail_when` expressions. Variables: `time`, `phase_elapsed`, `hr`, `spo2`,
    `etco2`, `rr`, `temp`, `nibp_sys`, `nibp_dia`, `nibp_map`, `fio2`, `vt`, `peep`, `gas_flow`,
    `sevoflurane`, `vent_mode`, `manual_vent`, `tube_position`, `capnography_shape`,
    `ecg_rhythm`. Functions: `any('id-glob')`, `count('id-glob')`, `phase_done('id')`. Operators:
    `&& || ! == != < <= > >=`. Exposes `inspectPredicate` + `KNOWN_PREDICATE_VARIABLES`/
    `FUNCTIONS` for the linter.
  - `parse.ts` — splits YAML frontmatter from markdown body (10-line splitter, no gray-matter),
    validates via Zod, returns `{ spec, body }`.
  - `interpret.ts` — `specToScenario(spec)` returns a runtime Scenario whose `check` closure runs
    the phase machine. Phase selection rule: **last matching `enter_when` wins** (authors list
    phases from least- to most-specific).
- `waveforms.ts` — pure sample generators. ECG morphology is a sum of Gaussian kernels per
  P/Q/R/S/T, switched by `EcgRhythm`. Called `SAMPLES_PER_TICK` (=2) times per frame from
  `physiology.ts`.
- `rubric.ts` — pure rubric assessment. `evaluateRubric(rubric, interventionEvents)` classifies a
  scenario's `critical_actions`/`supporting_actions` as done/late/missed and `dangerous_actions`
  as performed/avoided, computes time-to-first-critical-action and an overall outcome. Action ids
  support globs and `'a|b'` alternation.

### Engine extras worth knowing

- The engine records `interventionEvents` (`{id, atSec}`) and a 1 Hz `vitalsHistory` per run —
  `getInterventionEvents()` / `getVitalsHistory()` feed the debrief rubric report and timeline
  replay.
- Each delivered manual-bag breath is recorded as a `manual-vent` intervention, so
  `any('manual-vent')` predicates treat realistic bagging as management. When
  `state.airwayObstructed` is true (complete laryngospasm, CICO — set via scenario snaps),
  breaths are recorded but move no gas.
- `engine.setMode('guided' | 'exam' | 'free')` is a first-class setting: exam suppresses scenario
  hints (via `ctx.suppressHints` in `Scenario.check`), free play skips scripted resolve/fail (via
  `ctx.freePlay` — the interpreter skips terminal checks, the engine ignores terminal flags).
- **Timed drug effects are reversible.** An intervention with `durationMs > 0` queues an
  `ActiveEffect`; `advanceEffects()` applies its `effect` delta once at onset and, at expiry,
  applies `invertModifierDeltas()` — negating only the additive `*Delta` fields (absolute fields
  like a converted rhythm stay converted). So a vasopressor bolus wears off instead of raising BP
  forever. Reversal writes to `state` (on top of the drift trajectory), never to `driftBaseline`.
  The concurrent-effect count is capped at `MAX_ACTIVE_EFFECTS` at queue time (oldest dropped),
  so the tick loop always iterates the full array — never a silent iteration cap.

### Drift baselines (Phase 1.4)

The engine maintains `state.driftBaseline` (a `Partial<DriftBaseline>`) alongside actual vitals.
Each tick, `applyDrift` lerps `state.hr` toward `state.driftBaseline.hr` at 1.0 BPM/sec (and
similar rates for other vitals). Scenarios set drift targets via `modifiers.baseline`; drug
effects (e.g. `adrenaline.effect = { hrDelta: 15 }`) write to `state.hr` directly and **persist on
top of the drift trajectory**. This is what makes drugs feel meaningful — without it, scenarios
would clobber every drug delta on the next tick.

`applyDrift` derives NIBP MAP as `dia + (sys − dia)/3` **only on ticks where sys or dia actually
drifted** (or drifts toward an explicit `baseline.nibp.map` target when one is set). An
explicitly-snapped MAP — e.g. a narrow-pulse-pressure shock state — is therefore preserved rather
than overwritten every tick.

> **Known limitation (deferred — see `docs/decisions.md` 2026-07-05):** phase `baseline` blocks
> currently **merge** into the accumulated drift picture, so a phase that omits a field silently
> inherits the previous phase's target. Making phase entry recompute the drift picture from scratch
> requires re-authoring the baseline-less phases across all 15 scenarios (clinical content) and is
> tracked in `tasks/backlog.md`.

## Trainer–trainee mode (`server/`)

`server/SimulationSession.ts` owns the authoritative engine per room. Key invariants:

- Rooms open as a **waiting room** (`phase 'idle'`): nothing runs until the trainer sends
  `start_scenario`. Restarting mid-session resets event/action logs and re-broadcasts metadata.
- Routine state broadcasts are throttled to 10 Hz (`publishAuthoritativeState`), but **terminal
  states and command-driven changes bypass the throttle** (`forceBroadcastState`) — see
  `docs/reviews/2026-06-11-simgas-deep-dive-review.md` for the terminal-desync investigation that
  motivated this. A `session_summary` (vitals history + intervention events) is broadcast at
  terminal for remote debriefs.
- Dose ledger, roster `connected` flags, and an actor-attributed action log (`action`/
  `action_log_snapshot`, trainer-only) are synced; `scenario_metadata` (including debrief body and
  rubric) goes to all clients.
- `open_debrief` (trainer-only) broadcasts `debrief_open` so the trainer controls when the group
  debrief opens.
- `SessionManager.ts` owns the room registry (join codes, roster); `protocolValidation.ts` is the
  Zod-backed gate on every inbound client message; `serializeState.ts` converts engine state to
  the wire format in `shared/protocol.ts`. See `docs/api.md` for the message catalogue.
- **Server-mode engine config**: rooms construct the engine with `generateWaveforms: false`.
  The server never transmits the ECG/SpO₂/ETCO₂/resp/art ring buffers (`serializeState` omits
  them) and remote clients regenerate waveforms locally, so the per-tick sample generation —
  the most expensive part of a tick — is skipped server-side. Scalar physiology, vitals history,
  events, and phase transitions are byte-for-byte identical to a waveforms-on run (pinned by an
  engine test). `SimulationSession.broadcast` also serializes each message **once** and sends the
  same string to every client via a raw transport (`sendRaw`) rather than `JSON.stringify`-ing per
  recipient (30 trainees × 10 Hz was 300 stringifies/s per room; now one).
- **Scenario loading** (`loadScenarios.ts`): scenario `.md` files are read + parsed **once** into a
  spec cache at boot (`initScenarioCache`, called from `index.ts` — fails fast, naming the file, on
  a malformed scenario). `start_scenario` then calls `buildScenario(id)`, an in-memory lookup that
  constructs a **fresh** `Scenario` per room via `specToScenario(spec)` — no disk I/O on the hot
  path and no interpreter state shared across rooms (the built `Scenario` is stateful; the cached
  spec is not). The scenarios directory resolves relative to the module (`SCENARIOS_DIR` override,
  else walked up from `server/` or `dist/server/`), **not** `process.cwd()`, so the built server
  runs from any working directory.

## Scenarios (`scenarios/`)

Each scenario is a `.md` file with YAML frontmatter (declarative phase machine) and a markdown
body (debrief content shown after the scenario ends). Example:

```yaml
---
id: anaphylaxis
label: Anaphylaxis
difficulty: medium
phases:
  - id: onset
    baseline: { hr: 130, spo2: 88, nibp: { sys: 70, dia: 50 } }
    events:
      - at: 10s
        text: "⚠ HR rising, BP falling — possible anaphylaxis"
  - id: untreated
    enter_when: "time > 30 && !any('adrenaline-*')"
    baseline: { hr: 155, spo2: 70 }
    fail_when: "phase_elapsed > 60"
    fail_snap: { ecgRhythm: asystole }
  - id: recovery
    enter_when: "any('adrenaline-*')"
    baseline: { hr: 85, spo2: 99 }
    resolve_when: "phase_elapsed > 90"
    resolve_snap: { hr: 78, spo2: 99 }
---
# Debrief markdown here
```

Scenario content changes (new scenario, rubric edits) go through the clinical review checklist in
`CONTRIBUTING.md`, not through this documentation system.

## UI (`ui/`)

- `context/SimulationContext.tsx` — single React bridge to the engine. Constructs one
  `SimulationEngine` per provider, throttles `setState` to ~5 Hz (numerics don't need 60 Hz), and
  exposes `state`, `phase`, `elapsedSeconds`, `eventLog`, scenario actions. **All engine access
  from React must go through `useSimulation()`** — do not instantiate the engine elsewhere.
- `pages/` — `StartPage` and `SimulationView`. `App.tsx` does its own minimal screen routing via
  local state (no router).
- `components/Monitor/` — canvas-based waveform renderers. `ECGCanvas` and
  `SimpleWaveformCanvas` take `engine` + `bufferKey` props and read
  `engine.state[bufferKey]`/`engine.state.bufferWritePos` **directly each frame** so they stay at
  60 fps regardless of the throttled React state.
- `hooks/useCanvasRenderer.ts` — runs a single persistent rAF loop with the latest `draw` stored
  in a ref. Do NOT list `draw` in effect deps — the original implementation did and tore down rAF
  on every parent render.
- `components/RightPanel/`, `Sidebar/`, `Scenario/` — intervention controls, event log/hints,
  scenario picker + mode toggle.
- `remote/` — trainee-facing views for trainer-trainee mode, driven by `shared/protocol.ts`
  messages rather than a local `SimulationEngine`.
- `context/remoteSessionReducer.ts` — the client half of the WS protocol as a **pure reducer**
  (`remoteSessionReducer(state, action)`): every `ServerMessage` maps to a case producing the next
  `RemoteSessionState`, unit-tested message-by-message. `RemoteSimulationContext` holds only the
  side-effect concerns the reducer can't (waveform-store writes, audio callbacks) and the
  synchronous refs the socket callback reads to decide how to apply a `state` snapshot
  (`getRemoteStateApplication`); it dispatches that decision into the reducer. Adding a message
  type = one reducer case + one test.

## Extension points

- **New scenario**: drop a `.md` file in `/scenarios/`. `npm run lint:scenarios` validates it
  (predicate syntax, known variables/functions, intervention/phase id refs, rubric ids, shadowed
  phases, duplicate event times, reachable ending). No code changes. Include the rubric fields
  (`learning_objectives`, `critical_actions`, `supporting_actions`, `dangerous_actions`,
  `references`, `author`, `last_reviewed`, plus `pack`/`qrh`) — see `CONTRIBUTING.md` for the
  clinical review checklist.
- **New intervention**: append to `INTERVENTIONS` in `engine/interventions.ts`. Set
  `durationMs: 0, onsetMs: 0` for instant effects; otherwise the engine queues an `ActiveEffect`
  that applies `effect` once at `onsetMs`. Optional: `precondition: (state) => boolean` +
  `preconditionFailureEvent` for state-dependent gating (see `intubate`/`extubate`). Wire the id
  into the relevant panel in `ui/components/RightPanel/`.
- **New machine setting**: extend the `Pick<PatientState, ...>` in both
  `SimulationEngine.updateMachineSettings` and `SimulationContext.updateMachineSettings`.
- **New patient field**: add to `PatientState` and `createBaselineState`, then to
  `PatientModifier` + `applyModifier` if it should be scenario/intervention-controllable. If it
  should drift, extend `DriftBaseline` + `applyDrift`. If it should be readable in predicates, add
  a case in `predicate.ts`'s `var` evaluator.
- **New ECG rhythm**: extend the `EcgRhythm` union in `patient.ts` and add a branch in
  `generateECGSample`.
