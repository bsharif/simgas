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
| `error` | `ErrorCode` + optional message. Codes: `bad_json`, `unknown_message_type`, `invalid_payload`, `message_too_large`, `not_found`, `unauthorized`, `session_full`, `server_full`, `already_connected`, `internal_error`, `rate_limited` |

`RemotePatientSnapshot` (in `shared/protocol.ts`) is the wire format for patient state — a curated
subset of `PatientState` plus scenario/phase metadata. It is produced by `server/serializeState.ts`
from the authoritative engine state, not the raw engine object.

## Adding a message type

Add the variant to `ClientMessage`/`ServerMessage` in `shared/protocol.ts`, extend the Zod schema
in `server/protocolValidation.ts` (client messages only), handle it in
`server/SimulationSession.ts`, and consume it in `ui/remote/`.
