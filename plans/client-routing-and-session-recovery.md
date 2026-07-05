# Add client routing and refresh/reload session recovery

## Objective

Give the app real URLs — so browser back/forward work, a trainee who refreshes mid-session
rejoins automatically, and a trainer can recover their room after an accidental reload.
This is the biggest single UX-reliability gap in trainer-trainee mode: phones lock, tabs
reload, and today any of that dumps the user back to the lobby while the server still holds
their session.

## Rationale

- `ui/App.tsx` (~lines 22–78) routes via `useState<Screen>`: no deep links, back button does
  nothing, refresh always lands on `'lobby'`.
- The one URL affordance, `?join=CODE`, is parsed and then **stripped** from the URL
  (~lines 25–36), so even that isn't refresh-recoverable.
- `WebSocketClient` instances are constructed inside lobby click handlers (~lines 43, 47)
  and stashed in state — session identity lives only in ephemeral component state, even
  though the server already issues reconnect tokens (`session_created`/`session_joined`
  carry `sessionCode` + `token`, and a `reconnect` message exists — `docs/api.md`).

The server-side machinery for recovery already exists; the client just throws the
credentials away.

## Proposed solution

- Introduce minimal routing — either `react-router` or a small hash-router (given the
  Netlify SPA redirect already exists for `/`, hash routing avoids server config; a
  `react-router` + the existing SPA fallback is equally fine). Routes: `/` (lobby),
  `/solo/:scenarioId?`, `/session/:code` (role determined by stored credentials),
  `/create`.
- Persist session credentials (`sessionCode`, reconnect `token`, `role`, display name) in
  `sessionStorage` keyed by code. On mounting `/session/:code` with stored credentials,
  attempt `reconnect` automatically; on failure show the existing error screen with
  "rejoin as new" and "back to lobby" actions.
- Keep `?join=CODE` links working by redirecting them into `/session/:code`-with-join-flow
  instead of stripping the parameter.
- Move `WebSocketClient` construction into a provider tied to the session route, not click
  handlers.

## Implementation steps

1. Read `ui/App.tsx`, `ui/remote/` (WebSocketClient, RemoteSimulationContext,
   TrainerView/TraineeView mounting), and the QR/join-link generation in
   `ui/components/Trainer/` to map every screen transition.
2. Add the router and translate the `Screen` state machine into routes; keep components
   unchanged where possible (this is a wiring change, not a redesign).
3. Add a `sessionCredentials` storage module (pure, unit-testable) with save/load/clear.
4. Implement auto-reconnect on `/session/:code` mount; wire `reconnect` failures to
   `ui/components/SessionErrorScreen.tsx`.
5. Update QR/invite links to the new URL shape; confirm `docs/local-network-setup.md`
   examples still hold and update them.
6. Tests: unit tests for the credentials module and route-decision logic; extend
   `e2e/room.spec.ts` with a "trainee reloads mid-scenario and is back in the room with
   monitor state" spec — this is the acceptance test that matters.

## Affected files/components

- `ui/App.tsx` (routing)
- `ui/remote/` (client construction, reconnect flow, RemoteSimulationContext)
- `ui/components/Trainer/` (invite link/QR generation)
- new `ui/session/credentials.ts` (or similar)
- `e2e/room.spec.ts`, new UI unit tests
- `docs/local-network-setup.md`, `docs/current-state.md`

## Acceptance criteria

- Refreshing a trainee mid-scenario returns them to the live session without re-entering
  code/name (E2E-covered).
- Refreshing the trainer recovers the trainer view for a live room via reconnect token.
- Browser back from a solo scenario returns to the lobby without a full reload.
- `?join=` QR links still work and now survive refresh.
- Solo play remains fully offline-capable (router must not require server round-trips).

## Complexity estimate

**L** — spans routing architecture, remote context lifecycle, storage, and E2E coverage;
multi-day.

## Risks / dependencies

- Reconnect edge cases (expired room, terminal-state room, token reuse on two tabs) need
  explicit handling — the server-side behaviours should be pinned by tests first (overlaps
  with the reconnect-edge-case gaps noted in `wire-session-cleanup-and-engine-teardown.md`).
- Adding a router touches nearly every screen transition; do it as its own PR with no
  behavioural extras.
- `AGENTS.md` documents "no router" as a convention — record the change in
  `docs/decisions.md` and update `AGENTS.md`/`docs/architecture.md`.
