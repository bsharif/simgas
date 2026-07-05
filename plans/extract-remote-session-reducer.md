# Extract the remote session message handling into a tested reducer

## Objective

Turn the state machine that drives every remote client — currently ~19 interleaved
`useState`/`useRef` declarations plus a large `onMessage` switch inside
`RemoteSimulationContext` — into a pure, unit-tested `remoteSessionReducer`, so protocol
handling bugs are caught by fast tests instead of two-browser E2E runs.

## Rationale

`ui/context/RemoteSimulationContext.tsx` (~lines 117–143) declares roughly 19 state/ref
hooks, and its `onMessage` handler (~lines 154–254) is a long switch that calls 15 setters
interleaved with ref mutations. This is the component that interprets every
`ServerMessage` for both trainer and trainee; it is effectively the client half of the
protocol, and it is only partially covered — the codebase already proved the right pattern
by extracting `getRemoteStateApplication` (~lines 89–109) with its own test
(`RemoteSimulationContext.test.ts`). The rest of the message handling deserves the same
treatment. As protocol work lands (versioning, new error codes, run identifiers — see
`protocol-versioning-and-error-codes.md`), an untested switch accumulates risk with each
message type.

## Proposed solution

- Define a `RemoteSessionState` interface capturing everything the switch currently
  scatters (roster, phase, scenario metadata, event log, dose ledger, action log, session
  summary, error state, connection status…), and a pure
  `remoteSessionReducer(state, message: ServerMessage): RemoteSessionState` in a new
  module (`ui/context/remoteSessionReducer.ts`).
- `RemoteSimulationContext` becomes `useReducer(remoteSessionReducer, …)` plus the few
  genuinely ref-based concerns (waveform store, staleness tracking already extracted).
- Unit-test the reducer message-by-message: catch-up snapshots replace state; incremental
  events append; `phase_change` transitions; `session_summary` at terminal;
  reconnect-replay ordering (snapshot-after-events); unknown message types are ignored
  without crashing.

## Implementation steps

1. Read `RemoteSimulationContext.tsx` fully; enumerate every piece of state the switch
   writes and every consumer of that state.
2. Define `RemoteSessionState` + reducer; port case-by-case, keeping the existing
   `getRemoteStateApplication` helper as-is (call it from the reducer or keep it adjacent —
   whichever preserves its test).
3. Swap the provider to `useReducer`; keep the exported context value shape identical so
   consumers (`TraineeView`, `TrainerView`, `SimulationBridge` wiring) don't change.
4. Write reducer tests covering each `ServerMessage` variant in `shared/protocol.ts` and
   the ordering edge cases above (the message catalogue in `docs/api.md` is the checklist).
5. Run `e2e/room.spec.ts` to confirm end-to-end behaviour is unchanged.

## Affected files/components

- `ui/context/RemoteSimulationContext.tsx`
- new `ui/context/remoteSessionReducer.ts` + `remoteSessionReducer.test.ts`
- (read-only) `shared/protocol.ts`, `docs/api.md` as the message checklist

## Acceptance criteria

- Every `ServerMessage` variant has at least one reducer unit test.
- `RemoteSimulationContext.tsx` contains no per-message setter logic — one `dispatch` per
  socket message.
- Context value shape unchanged; `e2e/room.spec.ts` passes without modification.
- A new protocol message now requires a reducer case + test, caught by an exhaustiveness
  check (`never` switch guard) at compile time.

## Complexity estimate

**M** — a disciplined refactor of the client's most stateful module with substantial test
authoring; ~1–2 days.

## Risks / dependencies

- Refs vs state: some current refs exist to dodge stale closures in socket callbacks;
  `useReducer`'s stable `dispatch` removes that need, but verify no consumer relied on
  synchronous ref reads.
- Do this **before** `protocol-versioning-and-error-codes.md`'s client work if possible —
  new error-code handling then lands as tested reducer cases.
