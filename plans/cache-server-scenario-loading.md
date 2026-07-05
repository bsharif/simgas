# Cache server scenario loading (and fix the cwd dependency)

## Objective

Load and parse scenario files once at server startup instead of re-reading the whole
`scenarios/` directory synchronously on every `start_scenario`, and make scenario resolution
independent of the process working directory so `npm start` works from anywhere.

## Rationale

`server/loadScenarios.ts` (~lines 58–78) does `readdirSync` + `readFileSync` +
`parseScenarioFile` + `specToScenario` for **all** scenarios every time
`SimulationSession.startScenario` (~line 380) is called — then discards all but the one
requested. Two problems:

1. **Event-loop stalls.** This is synchronous disk I/O plus full DSL parsing on the single
   Node event loop. Every other room's ticks and broadcasts stall while one trainer starts
   or restarts a scenario. It gets worse linearly with scenario count.
2. **`process.cwd()` fragility.** Scenario paths resolve via `process.cwd()` (~line 58), so
   the built server (`dist/server/index.js`, run by `npm start`) only works when launched
   from the repo root. Launching from anywhere else (systemd unit, process manager, double-
   click) breaks scenario loading at runtime, not at startup.

## Proposed solution

- At server startup, load and parse all scenarios once into a
  `Map<string, { spec, scenario, body }>` keyed by id; `startScenario` becomes a Map lookup.
  Fail fast at boot with a clear message listing any scenario that fails to parse (better
  than failing when a trainer clicks Start mid-lesson).
- Resolve the scenarios directory relative to the server entry file
  (`path.dirname(fileURLToPath(import.meta.url))` walked up to the package root, or an
  explicit `SCENARIOS_DIR` env var with a sane default), not `process.cwd()`.
- Note: `specToScenario` produces a stateful interpreter closure (it has per-run state and a
  `reset()` hook). Cache the parsed **spec**, and build a fresh `Scenario` via
  `specToScenario(spec)` per `start_scenario` — that call is cheap once file I/O and
  parsing are amortized, and it avoids sharing interpreter state across rooms.

## Implementation steps

1. Read `server/loadScenarios.ts` and the call site in `server/SimulationSession.ts`
   (`startScenario`) to confirm exactly what is recomputed per start.
2. Refactor `loadScenarios` into `loadScenarioSpecs(dir): Map<id, {spec, body}>` called once
   in `server/index.ts` (or a module-level lazy singleton), plus
   `buildScenario(id): Scenario` used by `startScenario`.
3. Implement entry-file-relative directory resolution with `SCENARIOS_DIR` override; verify
   it works both under `tsx` dev (`npm run dev:server`) and the tsup bundle (`npm start`
   from a different cwd).
4. Add boot-time validation: log-and-exit (or log-and-skip with a prominent warning) on any
   scenario that fails schema/parse, listing file and error.
5. Tests: unit test the resolver with a temp dir; server test asserting two rooms starting
   the same scenario don't share interpreter state (existing behaviour, now guarded);
   a test that `start_scenario` works when `process.cwd()` is not the repo root (spawn or
   chdir in a test, or inject the dir).
6. Verify `npm run smoke:production` (production smoke script) still passes.

## Affected files/components

- `server/loadScenarios.ts` (cache + path resolution)
- `server/SimulationSession.ts` (`startScenario` lookup)
- `server/index.ts` (boot-time load + validation)
- `server/loadScenarios.test.ts` (new/extended tests)
- `docs/architecture.md` (server scenario-loading note)

## Acceptance criteria

- `start_scenario` performs no disk I/O (verifiable by mocking `fs` in a test).
- The built server starts and serves scenarios when launched from a directory other than
  the repo root.
- A malformed scenario file is reported at boot with file name and parse error.
- Restarting a scenario or running it in two rooms concurrently shows no shared phase
  state.

## Complexity estimate

**S** — one module refactor with clear seams and existing tests to extend; under a day.

## Risks / dependencies

- Watch the interpreter-state subtlety in step 2's note — caching built `Scenario` objects
  (not specs) would introduce cross-room state bleed. The `reset()` hook mitigates but
  per-room construction is safer.
- None external; independent of other server plans.
