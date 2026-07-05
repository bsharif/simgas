# Add protocol versioning and structured error codes to the WS protocol

## Objective

Let clients and server detect version skew explicitly, and give the client enough error
structure to show actionable messages — instead of silently mis-parsing after a deploy or
collapsing distinct failures into `unauthorized`.

## Rationale

1. **No protocol version anywhere.** Neither `ClientMessage` nor `ServerMessage`
   (`shared/protocol.ts` ~lines 96–142) carries a version. The deployed SPA is cached
   aggressively (Netlify serves hashed assets with 1-year `immutable` caching,
   `netlify.toml` ~lines 26–29), so a stale client talking to an upgraded server is a real,
   recurring configuration — today it fails as silent mis-parsing or Zod rejections with no
   user-comprehensible explanation.
2. **Error codes are coarse.** `ErrorCode` (`shared/protocol.ts` ~lines 144–152) collapses
   distinct failures: `unauthorized` covers both wrong-role and unknown-token
   (`server/SimulationSession.ts` ~lines 130, 214); there is no code for
   server-at-capacity; acting before the scenario starts is a silent no-op
   (`handleClientMessage` ~lines 223–258 does nothing and sends nothing when the engine is
   null). The optional free-text `message` is the only disambiguation, and clients
   shouldn't parse prose.
3. **No command correlation.** Commands are fire-and-forget; an `error` can't be tied to
   the `intervene` that caused it, so the trainee UI can't show "that dose was rejected"
   next to the button that was pressed.
4. **`ScenarioMetadataMessage` leaks `unknown`-typed payloads** (`baseline?: unknown`,
   `snap?: unknown`, `shared/protocol.ts` ~lines 63–64), defeating the typed protocol.

## Proposed solution

- Add `PROTOCOL_VERSION` (integer) to `shared/protocol.ts`. Clients send it on
  `create_session`/`join_session`/`reconnect`; the server rejects mismatches with a new
  `protocol_mismatch` error whose payload includes both versions, and the client renders
  "This page is out of date — refresh to update." Bump the constant in any PR that changes
  message shapes (note this rule in `docs/api.md`).
- Expand `ErrorCode`: `invalid_token`, `wrong_role`, `server_full`, `scenario_not_started`,
  `rate_limited`, `protocol_mismatch`, `internal_error` (some of these are also introduced
  by the session-lifecycle and hardening plans — coordinate; this plan owns the enum
  design). Keep `message` strictly human-facing.
- Optional client-supplied `requestId?: string` on command messages, echoed on the
  corresponding `error` (and optionally on an `ack`), so the UI can attribute failures.
  Make it optional end-to-end for backward compatibility.
- Replace the `unknown` fields in `ScenarioMetadataMessage` with proper types derived from
  the scenario spec types, or drop them from the wire if clients don't consume them
  (verify usage in `ui/remote/` first).

## Implementation steps

1. Inventory every `send({ type: 'error' … })` in `server/SimulationSession.ts` and
   `server/index.ts`; map each to a specific new code.
2. Add `PROTOCOL_VERSION` + handshake fields to `shared/protocol.ts` and the Zod schemas in
   `server/protocolValidation.ts`; implement the server-side check.
3. Add the silent-no-op fix: engine-null command paths reply `scenario_not_started`.
4. Thread `requestId` through validation → session handlers → error responses.
5. Client: `ui/remote/` (WebSocketClient + `RemoteSimulationContext`) sends the version,
   surfaces `protocol_mismatch` as a refresh prompt, and routes coded errors to
   user-visible states (the join/create error screens already exist —
   `ui/components/SessionErrorScreen.tsx`).
6. Type or remove the `unknown` metadata fields.
7. Tests: `server/protocolValidation.test.ts` for new schemas; `server/index.test.ts` for
   version mismatch and pre-start command errors; a UI unit test for error-code → message
   mapping.
8. Update `docs/api.md` (version rule, full error-code table).

## Affected files/components

- `shared/protocol.ts`, `server/protocolValidation.ts`
- `server/SimulationSession.ts`, `server/index.ts`
- `ui/remote/` (WebSocketClient, RemoteSimulationContext, error surfaces)
- `server/*.test.ts`, UI unit tests
- `docs/api.md`

## Acceptance criteria

- A client sending an older `PROTOCOL_VERSION` receives `protocol_mismatch` and the UI
  shows a refresh prompt (covered by a server test + a UI test).
- Every server error path emits a distinct, documented code; no client logic parses the
  free-text `message`.
- A trainee pressing a drug button before scenario start gets visible feedback, not
  silence.
- `shared/protocol.ts` contains no `unknown`-typed message fields.

## Complexity estimate

**M** — protocol-wide but mechanical; touches shared types, server, and client; ~2 days.

## Risks / dependencies

- Coordinate the `ErrorCode` additions with `wire-session-cleanup-and-engine-teardown.md`
  (`server_full`, `internal_error`) and `harden-websocket-endpoint.md` (`rate_limited`) —
  whichever lands first adds its codes; this plan defines the complete enum.
- Version bump discipline is procedural — enforce via the `docs/api.md` "Adding a message
  type" checklist.
