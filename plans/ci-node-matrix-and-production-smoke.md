# CI: add a Node matrix, pin engines, and run the production smoke test

## Objective

Make CI verify what actually ships and where it runs: the built server bundle is currently
never booted in CI, the Node version story is internally inconsistent, and local dev has no
version pin.

## Rationale

- **The production server bundle is never started.** `package.json` (~line 23) defines
  `smoke:production` (`scripts/production-smoke.ts` boots `npm start` — i.e.
  `dist/server/index.js` — and polls `/health`), but `.github/workflows/ci.yml` never runs
  it. CI compiles the tsup bundle (`npm run build`) but a broken server bundle (bad ESM
  resolution, missing dep, bundler regression) ships green. Trainer-trainee rooms are hosted
  by exactly this artifact.
- **Node version drift.** CI pins `node-version: 20` in both jobs (`ci.yml` ~lines 23, 51);
  `netlify.toml` (~line 15) says `NODE_VERSION = "20"`; `tsup.config.ts` (~line 7) targets
  `node20` — but `package.json` (~line 42) has `@types/node: ^24`, so the code typechecks
  against APIs that may not exist on the runtime. There is no `engines` field and no
  `.nvmrc`, so contributors run whatever they have.
- **Thin E2E retry budget.** `playwright.config.ts` (~lines 12–14) allows one retry in CI
  for a suite that drives two browser contexts through real WebSockets and 30 s
  time-scaled waits — a known-flaky class.

## Proposed solution

- Add `npm run smoke:production` as a CI step after Build in the main job.
- Add a Node matrix (`[20, 22]`) to the test job; keep the E2E job on one version (matrix
  E2E is slow for little signal).
- Add `"engines": { "node": ">=20" }` to `package.json` and commit an `.nvmrc` (`20`).
  Align `@types/node` with the lowest supported runtime major (downgrade to `^20`) so the
  type surface matches reality.
- Bump Playwright `retries` to 2 in CI.

## Implementation steps

1. Edit `.github/workflows/ci.yml`: matrix on the test job, smoke step after build.
2. Add `engines` + `.nvmrc`; change `@types/node` to `^20` and run
   `npm install && npm run typecheck && npm test` to surface any type fallout (fix or
   consciously bump the supported floor — record which).
3. Bump `retries: process.env.CI ? 2 : 0` in `playwright.config.ts`.
4. Verify the smoke script is CI-friendly (port availability, teardown on failure — read
   `scripts/production-smoke.ts` and harden its cleanup if it can leak a process on a
   failed poll).
5. Update `AGENTS.md`/`README.md` if either documents Node requirements.

## Affected files/components

- `.github/workflows/ci.yml`
- `package.json` (`engines`, `@types/node`), `.nvmrc` (new)
- `playwright.config.ts`
- `scripts/production-smoke.ts` (cleanup hardening if needed)

## Acceptance criteria

- A PR that breaks the server bundle at boot fails CI at the smoke step.
- CI runs unit tests on Node 20 and 22.
- Fresh clones with `nvm use` / editors reading `engines` get the supported version.
- Typechecking runs against Node 20 types.

## Complexity estimate

**S** — CI/config edits with one dependency alignment; under a day.

## Risks / dependencies

- The `@types/node` downgrade may surface type errors if code accidentally used 24-only
  APIs — that discovery is the point; fix forward deliberately.
- Matrix doubles unit-test CI time (it's the fast job; acceptable).
