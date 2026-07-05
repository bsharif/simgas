# API — trainer-trainee WebSocket protocol

SimGas has no REST/HTTP API. Solo play never talks to a server; the only network surface is the
WebSocket protocol used by trainer-trainee rooms, defined in `shared/protocol.ts` and enforced
server-side by `server/protocolValidation.ts` (Zod schemas — reject anything malformed before it
reaches `SimulationSession`). See `docs/architecture.md` for how the session owns the engine and
`docs/local-network-setup.md` for how to actually host/join a room on a LAN.

There is no authentication beyond a session join code + reconnect token; this is intentionally
a local-network teaching tool, not a hosted multi-tenant service.

## Connecting

- Server listens on `DEFAULT_PORT = 4174` (`server/index.ts`), one `WebSocketServer` shared by all
  rooms.
- Heartbeat: server pings every 20s (`PING_EVERY_MS`) and terminates a socket after 45s of
  silence (`STALE_AFTER_MS`).
- Roles: `trainer` (creates the room, controls the scenario) or `trainee` (joins with a code).
- Rate limiting: per-socket message rate (20/s sustained, 40 burst) and per-IP join-attempt rate (10/min). Breaching either returns `rate_limited`; repeated breaches close the socket.
- Origin verification: browser clients must originate from the same host, localhost, or an origin listed in `ALLOWED_ORIGINS`. Non-browser clients (no Origin header) must set `ALLOW_NO_ORIGIN=true`. See `docs/local-network-setup.md`.
- Max WebSocket frame: 32 KB — aligned with the application-level `MAX_MESSAGE_BYTES` cap in `server/protocolValidation.ts`.
- **Protocol version**: `PROTOCOL_VERSION` (`shared/protocol.ts`, integer). Clients stamp it on
  `create_session`/`join_session`/`reconnect`; the server rejects a mismatch with
  `protocol_mismatch` (payload carries `serverProtocolVersion`) so a stale cached SPA prompts the
  user to refresh instead of silently mis-parsing. A client that omits the version is accepted
  (legacy/backward-compatible). **Adding a message type or changing a message shape → bump
  `PROTOCOL_VERSION`.**
- **Command correlation**: gameplay commands (`intervene`, `update_machine_settings`,
  `set_manual_ventilation`) may carry an optional `requestId`; the server echoes it on the
  corresponding `error` so the UI can attribute a rejection to the button that was pressed.

### Error codes

The server never relies on the free-text `message` for logic — clients switch on `code`
(`message` is human-facing only). Full `ErrorCode` set (`shared/protocol.ts`):

| Code | Meaning |
|---|---|
| `bad_json` | Frame was not valid JSON |
| `unknown_message_type` | `type` not in the protocol |
| `invalid_payload` | Failed Zod schema validation |
| `message_too_large` | Exceeded the 20 KB application cap |
| `not_found` | Unknown session code |
| `unauthorized` | Command from a socket with no established session |
| `wrong_role` | Trainee attempted a trainer-only command |
| `invalid_token` | Reconnect with an unknown/expired token |
| `session_full` | Room at its 30-trainee cap |
| `server_full` | Server at its 100-room cap |
| `already_connected` | Second session-establishing message on a bound socket |
| `rate_limited` | Per-socket or per-IP rate limit tripped |
| `scenario_not_started` | Gameplay command before the trainer started the case |
| `protocol_mismatch` | Client `protocolVersion` ≠ server's (refresh required) |
| `internal_error` | Unexpected server-side throw |

## Client → server messages (`ClientMessage`)

| type | Role | Purpose |
|---|---|---|
| `create_session` | trainer | Create a room for a given `scenarioId`, become trainer |
| `join_session` | trainee | Join by `sessionCode` + display `name` |
| `reconnect` | either | Resume a dropped connection via `sessionCode` + `token` |
| `start_scenario` | trainer | Leave the waiting room and start/restart `scenarioId` |
| `intervene` | either | Apply an intervention by id (`INTERVENTIONS` in `engine/interventions.ts`) |
| `update_machine_settings` | either | Patch ventilator/anaesthetic machine settings |
| `set_manual_ventilation` | either | Start/stop manual bagging |
| `override` | trainer | Force patient state fields directly (debug/teaching override) |
| `clear_trainer_overrides` | trainer | Remove all active overrides |
| `advance_phase` / `clear_forced_phase` | trainer | Force or unforce a specific scenario phase |
| `inject_event` | trainer | Push a free-text event into the log |
| `add_note` | trainer | Add a note, optionally flagged `teaching` |
| `open_debrief` | trainer | Broadcast `debrief_open` so all clients open the debrief together |
| `pause` / `resume` | trainer | Pause/resume the simulation clock |
| `end_session` | trainer | Tear down the room |

## Server → client messages (`ServerMessage`)

| type | Purpose |
|---|---|
| `session_created` / `session_joined` | Ack with `sessionCode` + reconnect `token` + `role` |
| `session_info` | Roster, phase, and current `scenarioId` snapshot |
| `scenario_metadata` | Scenario label, debrief body, QRH ref, rubric, phase list — sent to all clients |
| `state` | `RemotePatientSnapshot` — throttled to 10 Hz (`publishAuthoritativeState`), except terminal/command-driven changes which bypass the throttle (`forceBroadcastState`) |
| `event_log_snapshot` / `event` | Full log on join, then incremental events |
| `phase_change` | `SimulationPhase` transition (`idle`/`running`/`resolved`/`failed`) |
| `dose_ledger` | Per-drug dose history for cooldown/max-dose UI |
| `action` / `action_log_snapshot` | Actor-attributed action timeline (trainer-only) |
| `debrief_open` | Trainer opened the shared debrief |
| `session_summary` | Vitals history + intervention events, broadcast at terminal, feeds remote debrief |
| `error` | `code: ErrorCode` (+ optional human `message`, echoed `requestId`, and `serverProtocolVersion` on `protocol_mismatch`). See the **Error codes** table above for the full set. |

`RemotePatientSnapshot` (in `shared/protocol.ts`) is the wire format for patient state — a curated
subset of `PatientState` plus scenario/phase metadata. It is produced by `server/serializeState.ts`
from the authoritative engine state, not the raw engine object.

## Adding a message type

Add the variant to `ClientMessage`/`ServerMessage` in `shared/protocol.ts`, extend the Zod schema
in `server/protocolValidation.ts` (client messages only), handle it in
`server/SimulationSession.ts`, and consume it in `ui/remote/`.
