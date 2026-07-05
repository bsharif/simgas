# Fix the dev workflow scripts and the README's stale deployment story

## Objective

Make the documented onboarding path actually produce a working full app, and stop the
README from telling deployers to use infrastructure the project doesn't have. Contributor
first-run experience and deployment docs are the project's front door.

## Rationale

- **`npm run dev` silently produces a half-working app.** `package.json` (~lines 7–10):
  `dev` and `dev:client` are both just `vite`; only `dev:full` also starts the WebSocket
  server. The README's command table documents `dev` — a newcomer following it gets solo
  mode, and trainer-trainee rooms fail opaquely (a dead WS proxy to port 4174).
- **The README claims Supabase is needed for realtime.** `README.md` (~lines 407–409):
  "Once Phase 4 (multi-user realtime) lands you'll also need a **Supabase** project for
  room state". Realtime landed long ago as a Node WebSocket server (`server/index.ts`,
  `npm start`). This sentence actively misleads anyone deploying rooms.
- **The command table is incomplete** (`README.md` ~lines 449–459): missing `dev:full`,
  `dev:server`, `test:e2e`, `test:e2e:ui`, `coverage`, `start`, `smoke:production` — i.e.
  the entire realtime and E2E workflow.
- **No internet-hosting story for the server.** Static hosting and LAN
  (`docs/local-network-setup.md`) are covered; hosting the Node WS server publicly
  (VPS/Fly/Render, `PORT` env var at `server/index.ts` ~line 170) is not.
- **Pre-commit misses scenario lint.** `package.json` (~lines 25–27): the hook runs
  `lint` + `typecheck` but not `lint:scenarios`, even though scenario edits are a primary
  contribution path and the lint is a CI gate — authors discover broken predicates only
  after pushing.

## Proposed solution

- Scripts: make `dev` run the full stack (`dev` → what `dev:full` does today) and keep a
  `dev:client` for client-only work; delete the duplicate. Rationale: the default command
  should produce the whole product; solo-only development is the special case.
- README: delete/rewrite the Supabase sentence; complete the command table; reconcile the
  "No backend / no network needed" opener with the trainer-trainee reality by scoping it
  explicitly to solo play; add a short "Hosting rooms on the internet" subsection (Node
  ≥20, `npm run build && npm start`, `PORT`, WebSocket-capable host, TLS/reverse-proxy
  note) and cross-link `docs/local-network-setup.md` for the LAN case.
- Pre-commit: append `lint:scenarios` to the hook (it's sub-second via `tsx`).

## Implementation steps

1. Update `package.json` scripts + `simple-git-hooks` pre-commit; run `npx simple-git-hooks`
   to reinstall the hook and verify a scenario syntax error blocks a commit.
2. Rewrite the affected README sections (deployment, command table, opener caveat).
3. Cross-check every command in the table actually exists and works.
4. Verify `docs/local-network-setup.md` agrees with the new `dev` semantics; update if it
   references `dev:full`.
5. Update `AGENTS.md`'s build/dev command section to match (it currently documents
   `dev` as client-only).

## Affected files/components

- `package.json` (scripts, pre-commit hook)
- `README.md` (deployment, commands, opener)
- `docs/local-network-setup.md`, `AGENTS.md` (command references)

## Acceptance criteria

- A fresh clone following the README's quick-start gets working trainer-trainee rooms.
- No mention of Supabase anywhere; the deployment section describes the real
  static-client + Node-server split for both LAN and internet.
- Command table lists every user-relevant script.
- Committing a scenario with a broken predicate is blocked by the pre-commit hook.

## Complexity estimate

**S** — scripts + docs; under a day.

## Risks / dependencies

- Changing `dev`'s meaning affects contributor muscle memory and any tooling/CI that
  invokes it (grep for `run dev` in workflows/scripts first — CI uses build/test, Playwright
  config starts its own servers, but verify).
- None otherwise; independent of all other plans.
