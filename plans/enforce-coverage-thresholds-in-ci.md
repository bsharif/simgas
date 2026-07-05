# Enforce coverage thresholds in CI

## Objective

Make test coverage a gate instead of a decoration: today coverage is collectable
(`npm run coverage`) but never run in CI and has no thresholds, so coverage of the
safety-relevant engine and server can silently erode.

## Rationale

- `vite.config.ts` (~lines 19–24) configures coverage with `reporter: ['text', 'html']` but
  no `thresholds` block.
- `.github/workflows/ci.yml` runs `npm run test` — never `npm run coverage` — so even the
  report is invisible in CI (`package.json` ~line 18 defines the script).
- The physiology engine and rubric are the clinical core of a teaching tool; the server owns
  session integrity for group teaching. Nothing currently stops a PR from landing untested
  branches in either.

## Proposed solution

- Add `coverage.thresholds` to the Vitest coverage config, scoped where it matters:
  start from *measured current values minus a small buffer* (ratchet approach — run
  `npm run coverage` first and set thresholds just below reality, e.g. current-5%, rather
  than aspirational numbers that force an unrelated test-writing project). Target scopes:
  `engine/**` and `server/**` (UI thresholds come later, once
  `ui-component-test-infrastructure.md` lands).
- Switch the CI test step to `npm run coverage` so thresholds fail the build, and upload
  the coverage report as a build artifact (`actions/upload-artifact`) for inspection.
- Add `json-summary` to reporters so future tooling (PR comments, badges) has data.

## Implementation steps

1. Run `npm run coverage` locally; record per-directory numbers for `engine/`, `server/`.
2. Add per-glob thresholds in `vite.config.ts` at measured-minus-buffer; verify a
   deliberate threshold bump fails locally (sanity-check enforcement actually works).
3. Edit `.github/workflows/ci.yml`: replace the `npm run test` step with
   `npm run coverage`; add the artifact upload step.
4. Document the ratchet convention in `AGENTS.md`'s testing section: when coverage rises
   meaningfully, raise the thresholds; never lower them to make a PR pass without a
   recorded decision.

## Affected files/components

- `vite.config.ts` (thresholds, reporters)
- `.github/workflows/ci.yml` (coverage step + artifact)
- `AGENTS.md` (ratchet convention)

## Acceptance criteria

- CI fails if `engine/**` or `server/**` coverage drops below the thresholds (verified
  once by a deliberate local check, not committed).
- Coverage report is downloadable from any CI run.
- Thresholds reflect measured reality (documented in the PR description), not guesses.

## Complexity estimate

**S** — configuration-only, one measurement pass; a few hours.

## Risks / dependencies

- Coverage collection slows the test step somewhat; acceptable for CI, and `npm run test`
  remains the fast local loop.
- UI thresholds intentionally deferred until component tests exist
  (`ui-component-test-infrastructure.md`).
