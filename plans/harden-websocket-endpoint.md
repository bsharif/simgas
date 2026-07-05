# Harden the WebSocket endpoint (maxPayload, origin check, rate limits, log caps)

## Objective

Close the low-effort abuse/DoS vectors on the trainer-trainee WebSocket server. Even as a
LAN teaching tool it runs on hospital/venue Wi-Fi shared with untrusted devices; a wedged
server mid-teaching-session is the failure mode the product can least afford.

## Rationale

Confirmed gaps, in severity order:

1. **No `maxPayload` on the WebSocketServer.** `server/index.ts` (~line 83) creates
   `new WebSocketServer({ server, path: '/ws' })`; the `ws` default is 100 MiB, buffered in
   memory *before* the `'message'` event fires. The existing 20 KB guard
   (`MAX_MESSAGE_BYTES` in `server/protocolValidation.ts` ~lines 8, 67) runs too late to
   help — a client can force repeated ~100 MB allocations. One-line fix.
2. **No origin verification.** Any web page open on a participant's device can connect to
   `ws://<lan-ip>:4174/ws` (WebSockets are exempt from CORS) and drive or snoop sessions —
   cross-site WebSocket hijacking.
3. **No rate limiting.** Nothing throttles per-socket message floods or per-IP
   `join_session` attempts. Join codes are 6 chars from a 32-char alphabet (~30 bits,
   `server/SessionManager.ts` ~lines 15, 59–68) — fine against enumeration *only if*
   attempts are limited.
4. **Unbounded server-retained logs.** `recordEvent` (`server/SimulationSession.ts`
   ~line 168) and `recordAction` (~line 205) push to uncapped arrays; every joining or
   reconnecting client receives full copies (`sendCatchUp` ~lines 359–364,
   `action_log_snapshot` ~lines 137–139). Long sessions plus `inject_event`/`add_note`
   grow memory and amplify catch-up payloads without bound. The engine already models the
   right discipline (`MAX_HISTORY_SAMPLES = 3600` for vitals history).

## Proposed solution

- `new WebSocketServer({ server, path: '/ws', maxPayload: 32_000 })` — aligned with (and
  slightly above) `MAX_MESSAGE_BYTES`.
- Origin allow-listing on upgrade: accept same-host origins and an optional
  `ALLOWED_ORIGINS` env list; log and reject others. Keep it permissive-by-configuration
  (LAN IPs vary) but secure by default: reject browser origins that don't match the serving
  host, allow non-browser clients (no Origin header) only behind an env flag.
- Token-bucket rate limiter per socket (e.g. 20 messages/s sustained, burst 40 — generous
  for legitimate use at 10 Hz UI interactions) and a per-IP limiter on
  `join_session`/`reconnect`/`create_session` attempts (e.g. 10/min). On breach: send
  `error` with a new `rate_limited` code, then close on continued abuse.
- Cap `eventLog` and `actionLog` as ring buffers (e.g. last 500 entries each, named
  constants); `sendCatchUp` sends the retained window. The debrief-critical data
  (vitals history, intervention events) already has its own bounded store.

## Implementation steps

1. Add `maxPayload` + a server test sending an oversized frame and asserting the socket is
   closed with error code 1009 (message too big) and the server stays healthy.
2. Implement origin verification in the upgrade path (`verifyClient` or explicit
   `handleUpgrade`); tests for allowed, disallowed, and missing Origin.
3. Implement the rate limiter as a small pure module (`server/rateLimit.ts`) with unit
   tests, then wire into the message handler and join paths; add `rate_limited` to
   `ErrorCode` in `shared/protocol.ts` and document in `docs/api.md`.
4. Convert `eventLog`/`actionLog` to capped ring buffers; tests asserting the cap and that
   catch-up snapshots reflect the retained window.
5. Document new env vars (`ALLOWED_ORIGINS`) in `docs/local-network-setup.md`.

## Affected files/components

- `server/index.ts` (maxPayload, origin check, limiter wiring)
- `server/rateLimit.ts` (new)
- `server/SimulationSession.ts` (log caps)
- `shared/protocol.ts` (`rate_limited` error code)
- `server/index.test.ts`, `server/SimulationSession.test.ts`, new `server/rateLimit.test.ts`
- `docs/api.md`, `docs/local-network-setup.md`

## Acceptance criteria

- An oversized WS frame is rejected at the transport layer without a large allocation.
- A foreign-origin browser connection is rejected by default.
- A message flood triggers `rate_limited` then disconnect; a normal teaching session (30
  trainees, active dosing) never trips the limits (tune with the E2E room spec as a sanity
  check).
- Event/action logs are bounded; a joining client's catch-up payload has a hard maximum
  size.

## Complexity estimate

**M** — four independent small changes on a security-sensitive path, each needing tests;
~1–2 days.

## Risks / dependencies

- Origin policy must not break the documented LAN flow (phone joins via `http://<lan-ip>`)
  — same-host-origin matching handles this; test with the E2E room spec.
- Rate limits that are too tight will hit legitimate rapid trainer actions (event
  injection during a crisis); tune generously and make constants named/configurable.
- Independent of other plans; can land incrementally (step 1 alone is worth shipping).
