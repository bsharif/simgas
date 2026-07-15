# AGENTS.md

Cross-platform instruction file for AI coding assistants working on SimGas. This is the
source of truth — tool-specific files (`CLAUDE.md`, etc.) just point back here.

## Project

SimGas is a browser-based anaesthetic crisis simulation monitor (Philips IntelliVue-style)
driven by a portable, pure-TypeScript physiology engine, plus a trainer–trainee mode for
group teaching over a local network. It targets iOS as an eventual native platform, so the
engine is deliberately framework-free (no React, no DOM) to stay Swift-portable. It is an
educational tool only — not for clinical use, diagnosis, or patient monitoring.

See `Product Requirements Document (PRD).md` for product scope and `docs/product.md` for a
condensed summary.

## Technology stack

- **Client**: Vite + React 19 + TypeScript, canvas-based waveform rendering, no router
  (manual screen state in `App.tsx`).
- **Server**: Express + `ws` (WebSocket) for trainer–trainee rooms, built with `tsup`.
- **Validation**: Zod (scenario DSL schema, WebSocket protocol messages).
- **Testing**: Vitest (engine + server unit/integration tests, node environment) and
  Playwright (E2E, `e2e/`).
- **Scenario authoring**: scenarios are Markdown files with YAML frontmatter, parsed by a
  hand-rolled DSL (tokenizer + recursive-descent predicate parser) — no external DSL library.

## Folder structure

```
engine/       Pure TypeScript physiology engine (no React/DOM). Portable to Swift.
  scenarios/dsl/   Scenario markdown → runtime Scenario compiler (schema, predicate parser, interpreter)
ui/           React 19 app. Imports from engine/, never the reverse.
  context/    SimulationContext — the only bridge between React and the engine
  components/ Monitor canvases, side panels, trainer/remote views
server/       Express + WebSocket server for trainer-trainee rooms (SimulationSession, SessionManager)
shared/       Types shared between client and server (WebSocket protocol)
scenarios/    Scenario content as .md files (YAML frontmatter + markdown debrief body)
scripts/      Standalone tooling (scenario linter, production smoke test)
e2e/          Playwright end-to-end specs
docs/         Architecture, product, decisions, roadmap docs (this system) + QRH reference material
tasks/        Active work and backlog tracking (this system)
```

## Coding conventions

- **One-way dependency**: `ui/` imports from `engine/`, never the reverse. The engine has no
  React, no DOM, no globals beyond `requestAnimationFrame`/`performance.now`.
- All engine access from React goes through `useSimulation()` in `ui/context/SimulationContext.tsx`
  — never instantiate `SimulationEngine` elsewhere.
- `tsconfig.app.json` is strict (`noUnusedLocals`, `noUnusedParameters`, `verbatimModuleSyntax`,
  `erasableSyntaxOnly`). Use `import type { ... }` for type-only imports. `erasableSyntaxOnly`
  forbids TypeScript constructor parameter properties — declare and assign explicitly.
- React 19's `react-hooks/purity` rule fires on `Date.now()`/`Math.random()` in render; suppress
  with an inline `eslint-disable-next-line` only when the impurity is intentional and bounded.
- **Styling**: prefer the CSS design tokens (`:root` custom properties in `ui/index.css` —
  `--color-accent`, `--color-danger`, `--color-success`, `--color-surface`, `--color-border`,
  `--color-text`, …) and the shared component classes (`.btn`, `.btn--primary`, `.btn--danger`)
  over new raw hex literals. When editing a file with inline styles, migrate its color/spacing
  literals to `var(--…)`/classes rather than adding more. (Exhaustive migration of the remaining
  inline-style-heavy files + an ESLint hex guard are tracked in `tasks/backlog.md`.)
- Adding a new scenario is a content change, not a code change: drop a `.md` file in `/scenarios/`.
- See `CLAUDE.md`'s architecture section (or `docs/architecture.md`) before touching the engine,
  scenario DSL, or trainer-trainee session code — the invariants there are load-bearing.

## Testing instructions

- `npm test` — Vitest, runs once (non-watch). Two projects (`vite.config.ts`): **node** for
  logic + pure helpers (`engine/**`, `server/**`, `shared/**`, `ui/**/*.test.ts`) and **jsdom**
  for React component tests (`ui/**/*.test.tsx`).
- **Component tests**: put render/interaction tests next to the component as `*.test.tsx`; they
  run in jsdom with `@testing-library/react` + jest-dom matchers (setup: `ui/test/setup.ts`,
  which stubs canvas). Target props/DOM semantics, not pixels — waveform drawing stays E2E.
  Seed examples: `ui/components/Monitor/NumericTile.test.tsx`, `SessionErrorScreen.test.tsx`,
  `Debrief/RubricReport.test.tsx`, `RightPanel/RightPanel.test.tsx`.
- Single test: `npx vitest run engine/patient.test.ts` (or add `-t "name"` to filter);
  `npx vitest run --project jsdom` for just component tests.
- `npm run coverage` — Vitest with coverage. CI runs this (not `npm test`) and fails if
  `engine/**` or `server/**` drop below the thresholds in `vite.config.ts`. These are a
  **ratchet**: when coverage rises meaningfully, raise the thresholds; never lower them to
  make a PR pass without a recorded decision in `docs/decisions.md`. UI thresholds are
  deferred until component-test infrastructure lands.
- `npm run test:e2e` — Playwright E2E (`npm run test:e2e:ui` for the interactive runner).
- `npm run lint:scenarios` — validates every `.md` scenario (schema, intervention/phase refs,
  predicate syntax, reachability). Run this after any scenario content change.
- New engine behaviour needs a test under `engine/**/*.test.ts`; new server behaviour under `server/`.
- Scenario success/failure paths get a regression test in
  `engine/scenarios/scenarios.integration.test.ts`.

## Build and lint commands

- `npm run dev` — Vite dev server + WebSocket server (full stack). `npm run dev:client` for
  client-only work.
- `npm run build` — type-checks (`tsc -b`) then builds client (Vite) and server (`tsup`).
- `npm run typecheck` — `tsc -b` only.
- `npm run lint` — ESLint over the repo.
- A pre-commit hook (`simple-git-hooks`) runs `lint` + `typecheck` + `lint:scenarios` before every commit. Only
  bypass with `SKIP_SIMPLE_GIT_HOOKS=1` in a genuine emergency.
- Before opening a PR, run: `npm run lint && npm run typecheck && npm test && npm run lint:scenarios && npm run build`.

## Documentation expectations

- Update `docs/current-state.md` whenever behaviour changes (what works, what's partial, known
  limitations).
- Update `docs/architecture.md` whenever architecture changes (new engine subsystem, new
  session invariant, new DSL construct).
- Record significant design decisions by appending to `docs/decisions.md` (never overwrite
  prior entries).
- Update `docs/roadmap.md` and `tasks/active.md` as work and scope progress.
- Scenario content changes go through the clinical review checklist in `CONTRIBUTING.md`, not
  through this AI-context system.
