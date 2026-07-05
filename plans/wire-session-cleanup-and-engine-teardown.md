# Wire up session cleanup, engine teardown, and message-handler error guarding

## Objective

Stop the trainer-trainee server from monotonically accumulating rooms and CPU until it
wedges: schedule the (already-implemented, never-invoked) session reaper, stop engines in
abandoned rooms, and make the WebSocket message handler unable to crash on a thrown error.
This is the single most impactful server fix — without it the server is guaranteed to
degrade over uptime.

## Rationale

Four related lifecycle defects, all confirmed in code:

1. **`SessionManager.cleanup()` is never called.** `server/SessionManager.ts` (~lines 51–57)
   implements expiry (`isExpired`, `lastEmptyAt`, `terminalAt`) and it is unit-tested — but
   nothing in `server/index.ts` ever schedules it. The `sessions` Map grows for the life of
   the process.
2. **At the 100-session cap, `create_session` throws uncaught.**
   `SessionManager.createSession` throws `'max sessions reached'` (~line 33);
   `server/index.ts` (~line 107) calls it inside `ws.on('message')` with no try/catch. Given
   defect 1, hitting the cap is inevitable; the client gets no error message and the server
   surfaces an uncaught exception.
3. **Abandoned running rooms tick forever.** `SimulationSession.disconnect` (~lines 147–156)
   only flips roster `connected` flags; the engine's ~62 Hz `setTimeout` tick loop
   (`scheduleFrame` at `server/SimulationSession.ts` ~lines 91–95) keeps generating full
   waveforms and drift for rooms nobody is in.
4. **A second `create_session` on one socket orphans the first room.** `server/index.ts`
   (~line 109) overwrites `connections.set(ws, …)` without checking for an existing binding;
   the first session's trainer stays "connected" but unreachable, and (per defect 1) the
   room is never reaped.

## Proposed solution

- In `createHttpServer` (`server/index.ts`), add a cleanup interval (e.g. every 30 s)
  calling `sessions.cleanup()`, cleared on server close — mirroring the existing heartbeat
  interval pattern (~lines 87–92).
- Give `SimulationSession` an explicit `teardown()` that stops/cancels the engine tick loop
  and clears timers; call it from `SessionManager.cleanup()` when reaping and from
  `end_session`. Additionally, when the last client disconnects from a running room, pause
  the engine (resume on reconnect) so empty rooms cost ~zero CPU even before expiry.
- Wrap the entire `ws.on('message')` handler body in try/catch: on error, log and send
  `{ type: 'error', code: 'internal_error' }` (add the code to `ErrorCode` in
  `shared/protocol.ts` if missing). Map the max-sessions throw to a specific error code
  (e.g. `server_full`).
- Reject a session-establishing message (`create_session`/`join_session`/`reconnect`) on a
  socket that is already bound to a session, with an `error` response.

## Implementation steps

1. Read `server/index.ts`, `server/SessionManager.ts`, `server/SimulationSession.ts`
   (lifecycle paths: create/join/disconnect/end, heartbeat interval, engine construction).
2. Add `SimulationSession.teardown()` (engine stop + timer cleanup); ensure `end_session`
   and reaping both route through it. Add pause-on-empty / resume-on-first-reconnect in
   `disconnect`/`reconnect` handlers (decide whether pausing an in-progress case on
   disconnect is desired for teaching — likely yes for fully-empty rooms only; record in
   `docs/decisions.md`).
3. Schedule `sessions.cleanup()` in `createHttpServer`; clear on close.
4. Add the try/catch envelope + `internal_error`/`server_full` codes
   (`shared/protocol.ts`, `server/protocolValidation.ts` untouched — codes are
   server→client). Handle the already-bound-socket case.
5. Server tests (`server/index.test.ts`, `server/SessionManager.test.ts`):
   - sessions past expiry are reaped by the running server (use fake timers);
   - creating the 101st session yields a clean `server_full` error, not a crash;
   - after all clients disconnect, the engine stops ticking (assert via a tick counter or
     fake-timer advancement showing no state mutation);
   - a second `create_session` on a bound socket errors and leaves the first session intact.
6. Update `docs/api.md` (new error codes) and `docs/current-state.md`.

## Affected files/components

- `server/index.ts` (cleanup interval, try/catch, socket-binding guard)
- `server/SimulationSession.ts` (`teardown`, pause-on-empty)
- `server/SessionManager.ts` (invoke teardown on reap)
- `shared/protocol.ts` (`ErrorCode` additions)
- `server/index.test.ts`, `server/SessionManager.test.ts`, `server/SimulationSession.test.ts`
- `docs/api.md`, `docs/current-state.md`, `docs/decisions.md`

## Acceptance criteria

- A soak test (or fake-timer test) creating and abandoning many rooms shows the session Map
  shrinking after expiry and no engine timers left running.
- The 100-room cap produces a client-visible `server_full` error; the server stays up.
- No code path in the message handler can throw out of the `'message'` listener.
- All existing server tests pass; reconnect-to-live-room behaviour is unchanged.

## Complexity estimate

**M** — several coordinated changes on the session lifecycle path with new tests; ~1–2 days.

## Risks / dependencies

- Pause-on-empty interacts with reconnect semantics (a trainee rejoining an empty-but-live
  room must resume cleanly) — cover with a reconnect test.
- Reaping must never tear down a room with connected clients; rely on the existing
  `lastEmptyAt`/`terminalAt` logic which is already tested.
- Independent of, but complementary to, `server-tick-and-broadcast-efficiency.md`.
