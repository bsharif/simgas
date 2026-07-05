# Cut server tick and broadcast cost (skip waveforms, serialize once, shared scheduler)

## Objective

Reduce per-room server CPU so a single laptop can host a classroom's worth of concurrent
trainer-trainee rooms. Today each room burns most of its tick budget computing waveform
samples that are never sent, re-serializes every broadcast per recipient, and self-schedules
its own ~62 Hz timer.

## Rationale

Three compounding costs, all confirmed in code:

1. **Server-side waveform generation is pure waste.** Every tick,
   `engine/physiology.ts` (~lines 436–452) fills five `Float32Array` ring buffers
   (ECG/SpO₂/ETCO₂/resp/art) — the most expensive part of the tick — but
   `server/serializeState.ts` sends none of them: remote clients regenerate waveforms
   locally (deterministic regeneration is an existing v0.5 feature). N rooms × 62 Hz ×
   5 generators of wasted math.
2. **Broadcast re-serializes per recipient.** `SimulationSession.broadcast` (~lines 439–443)
   fans out via `sendJson` (`server/index.ts` ~lines 59–61), which calls `JSON.stringify`
   once *per client*. At 30 trainees × 10 Hz, the same snapshot is stringified 300×/s per
   room.
3. **One `setTimeout(…, 16)` loop per room.** The server engine runtime
   (`server/SimulationSession.ts` ~lines 91–95) has each room self-schedule a 16 ms timer.
   With many rooms the event loop services N callbacks every 16 ms with no coordination or
   back-pressure.

## Proposed solution

- Add an engine option (e.g. `new SimulationEngine({ generateWaveforms: false })` or a
  runtime flag) that skips the waveform-sample loop and buffer prefill while keeping
  scalar physiology, history, and events identical. The server constructs its engines with
  waveforms disabled. Guard with an engine test proving scalar behaviour is unchanged.
- Serialize once per broadcast: `broadcast` stringifies the message a single time and hands
  the string to a `sendRaw(ws, str)` helper; keep `sendJson` for one-off sends.
- (Second-order, do last) Replace per-room self-scheduling with one shared interval driving
  all rooms at a fixed step — a `ServerTicker` that calls each live session's tick in turn.
  Alternatively, lower the server tick rate: nothing about the server path needs 62 Hz when
  broadcasts are 10 Hz — a 20–30 Hz fixed step with `deltaMs` passed through keeps
  physiology identical (the engine is already delta-time based). Measure before/after.

## Implementation steps

1. Benchmark baseline: a small script (scratch, not committed, or extend
   `scripts/production-smoke.ts`) creating N rooms with running scenarios and sampling
   `process.cpuUsage()` — establishes the number for the acceptance criterion.
2. Implement the `generateWaveforms: false` engine option in `engine/physiology.ts`
   (constructor option; skip `prefillBuffers` and the per-tick sample loop). Engine test:
   with waveforms off, scalar vitals/history/events match a waveforms-on run tick-for-tick.
3. Wire the option in `server/SimulationSession.ts` engine construction.
4. Refactor `broadcast`/`sendJson` for single serialization per fan-out.
5. Evaluate the shared-scheduler/lower-tick-rate change; if adopted, implement behind the
   same `EngineRuntime` seam (`scheduleFrame`) so the engine is untouched; run the full
   server test suite (timing-sensitive tests use fake timers and should be unaffected, but
   verify the 10 Hz throttle and force-broadcast tests still pass).
6. Re-run the benchmark; record numbers in the PR and update `docs/architecture.md` with the
   server-mode engine configuration.

## Affected files/components

- `engine/physiology.ts` (waveform-generation option)
- `server/SimulationSession.ts` (engine construction, broadcast)
- `server/index.ts` (`sendJson`/`sendRaw`)
- `engine/physiology.test.ts`, `server/SimulationSession.test.ts`
- `docs/architecture.md`

## Acceptance criteria

- With 10 concurrent running rooms, server CPU is measurably and substantially lower than
  baseline (record before/after; expect the waveform skip alone to dominate).
- Remote clients' rendered waveforms and vitals are visually/behaviourally unchanged
  (E2E `e2e/room.spec.ts` passes).
- Terminal-state force-broadcast semantics unchanged (existing desync regression tests
  pass — see `docs/decisions.md` 2026-06-11 entry).
- One `JSON.stringify` per broadcast regardless of client count (assertable via a spy in a
  server test).

## Complexity estimate

**M** — engine option + server refactor with careful invariant preservation and a
benchmark; ~2 days.

## Risks / dependencies

- The waveform flag must not desync `bufferWritePos`-dependent logic; check nothing
  server-side reads the buffers (serializeState confirmed not to).
- The scheduler change is the riskiest piece — it's separable; ship steps 2–4 first.
- Complements `wire-session-cleanup-and-engine-teardown.md` (fewer live engines) — no hard
  ordering.
