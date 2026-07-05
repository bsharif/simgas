# Don't show trainees a fake healthy patient before the first state snapshot

## Objective

Show a "waiting for vitals" placeholder on remote clients until the first authoritative
`state` message arrives, instead of rendering a synthetic healthy baseline patient.

## Rationale

`ui/context/RemoteSimulationContext.tsx` (~line 117) seeds the remote state with
`createBaselineState()` so the monitor components always have something to render. The
consequence: between joining and the first server snapshot (and notably in the waiting room
before the case starts), a trainee's monitor can display a *fabricated* healthy patient —
normal HR, SpO₂ 99 — that corresponds to nothing the trainer sees. In a clinical teaching
tool, showing invented vitals even briefly undermines exactly the trust trainer-trainee
mode depends on ("is your screen showing what mine shows?"). The provider already tracks
receipt internally (`hasReceivedStateRef`), so the signal exists; it just isn't surfaced.

## Proposed solution

Expose a `hasState: boolean` from the remote context (true after the first applied `state`
message, reset on scenario restart per the existing staleness logic). In the trainee and
trainer monitor surfaces, gate the monitor on it: render the existing waiting-room screen
(pre-start) or a minimal "waiting for vitals…" placeholder styled like a monitor in standby
(dashes for numerics, flat traces are acceptable — real monitors show `-?-` when a probe is
disconnected, which is the authentic treatment) until real data arrives.

## Implementation steps

1. Read `RemoteSimulationContext.tsx` (baseline seeding, `hasReceivedStateRef`, restart/
   staleness reset in `getRemoteStateApplication`) and the monitor mounting in
   `TraineeView.tsx`/`TrainerView.tsx`.
2. Promote the received-state flag into context state (or the reducer, if
   `extract-remote-session-reducer.md` has landed — then it's one reducer field).
3. Gate the monitor render; implement the standby treatment (`-?-`/dashes via a prop on
   `NumericTile`s or a lightweight overlay — pick the smaller diff).
4. Ensure a scenario restart re-enters standby until the first post-restart snapshot
   (existing force-broadcast on start makes this window tiny, but the gate must not flash
   stale pre-restart vitals).
5. Test: reducer/unit test for the flag lifecycle (join → standby; first state → live;
   restart → standby → live); extend `e2e/room.spec.ts` to assert the trainee monitor shows
   the standby treatment before start and live vitals after.

## Affected files/components

- `ui/context/RemoteSimulationContext.tsx`
- `ui/remote/TraineeView.tsx`, `ui/remote/TrainerView.tsx`
- possibly `ui/components/Monitor/NumericTile.tsx` (standby display)
- `e2e/room.spec.ts`, UI unit tests

## Acceptance criteria

- A trainee who joins before scenario start never sees fabricated numeric vitals.
- The first authoritative snapshot swaps standby → live without remount jank.
- Restart returns to standby until fresh state arrives.
- `e2e/room.spec.ts` covers the pre-start standby assertion.

## Complexity estimate

**S** — one flag surfaced plus a gated render and tests; under a day.

## Risks / dependencies

- If `extract-remote-session-reducer.md` is planned, land it first (this becomes a trivial
  reducer field); otherwise implement against the current context — both orders work.
- Keep the waveform canvases mounted where the QR-invite lesson applies (see commit
  `cbeeebb`: unmounting canvases loses state) — prefer an overlay/standby-value approach
  over unmounting the monitor tree.
