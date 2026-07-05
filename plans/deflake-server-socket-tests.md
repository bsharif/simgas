# De-flake the server socket tests (wall-clock waits → event-driven)

## Objective

Remove the wall-clock timing assumptions from `server/index.test.ts` so the server
integration tests stop being the suite's most likely CI flake as runner load grows.

## Rationale

`server/index.test.ts` opens real `ws` sockets against real ports and synchronizes with
wall-clock patterns: a hard 1-second `setTimeout` rejection (~line 8) and a
`Date.now()`-deadline busy-poll checking `messages.length` every 1 ms (~lines 26–36). Under
CI runner load (the unit and E2E jobs share infrastructure), 1-second hard deadlines on
real socket round-trips are the classic flake source. The rest of the server suite
(`SimulationSession.test.ts`) already uses `vi.useFakeTimers()` correctly — the pattern gap
is only in the socket-level tests, which legitimately need real sockets but not real-time
polling.

## Proposed solution

Replace polling/deadlines with event-driven awaiting: a small test helper
`waitForMessage(socket, predicate, { timeoutMs })` that resolves on the matching `message`
event and rejects on socket close/error or a generous timeout (e.g. 10 s — it only fires on
genuine failure, so a large value costs nothing when green). Collect messages via an
event-pushed array + promise handoff, not a 1 ms `setTimeout` loop. Keep real sockets —
that's the point of these tests — but make time irrelevant to their success.

## Implementation steps

1. Read `server/index.test.ts` fully; inventory every wait/poll site.
2. Add the helper (in-file or `server/testUtils.ts` if other suites can use it).
3. Convert each poll/deadline to the helper; raise residual timeouts to failure-only
   generosity.
4. Run the suite in a loop locally (`npx vitest run server/index.test.ts` ×20, or
   `--repeat` if available) to confirm stability; optionally run under CPU throttling.

## Affected files/components

- `server/index.test.ts`
- possibly new `server/testUtils.ts`

## Acceptance criteria

- No `setTimeout`-based polling or sub-2s hard deadlines remain in socket tests.
- 20 consecutive local runs pass; suite wall-time not meaningfully worse.
- Test failures still produce useful messages (which expected message never arrived).

## Complexity estimate

**S** — one test file refactor; a few hours.

## Risks / dependencies

- None. Pairs naturally with new socket tests from
  `wire-session-cleanup-and-engine-teardown.md` and `harden-websocket-endpoint.md` — land
  this first so those tests are written against the stable helper.
