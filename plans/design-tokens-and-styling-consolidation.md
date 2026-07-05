# Introduce design tokens and consolidate the two styling systems

## Objective

Establish CSS custom properties (design tokens) for the palette, spacing, and recurring
component patterns, and fold the heaviest inline-style hotspots onto them — so theming,
dark-mode variants, or any brand/palette change stops being a find-and-replace across
dozens of files.

## Rationale

The UI currently runs two parallel styling systems with no shared values:

- a 1474-line hand-written `ui/index.css` (BEM-ish classes: all monitor chrome, animations,
  the responsive tray), and
- heavy inline-style objects — `ScenarioCreator.tsx` has ~122 `style={{}}` sites,
  `RemoteDebrief.tsx` ~30, `DebriefView.tsx` ~29, `MonitorSettings.tsx` ~25.

Colors like `#1a5276`, `#1a6e4c`, `#cc0000` are duplicated as string literals across many
files; the same button style object (`padding:'9px 18px', border:'1px solid #1a5276'…`) is
copy-pasted across `DebriefView`, `RemoteDebrief`, and `TrainerView` (e.g. `TrainerView.tsx`
~246–259). Consequences: the WCAG contrast pass had to hunt literals file-by-file; a future
colorblind-friendly mode (PRD requirement) or theme option is currently impractical; and
inline styles can't respond to media queries (blocking work like reduced-motion and
responsive plans).

## Proposed solution

- Define a `:root` token block at the top of `ui/index.css`: semantic color tokens
  (`--color-accent`, `--color-danger`, `--color-surface`, alarm severity colors matching
  the monitor palette), spacing scale, radii, and font sizes. Derive tokens from the
  *existing* values — this is consolidation, not a redesign.
- Add shared component classes for the recurring patterns: `.btn`, `.btn--primary`,
  `.btn--danger`, `.dialog-footer`, `.card` — replacing the copy-pasted style objects.
- Migrate by hotspot, not exhaustively: the four inline-style-heavy files above plus
  `TrainerView`. Elsewhere, replace only color/spacing literals with `var(--…)` when a file
  is already being touched (document this convention in `AGENTS.md`).
- Add a lint guard against regression: an ESLint rule (e.g. `no-restricted-syntax` matching
  hex-color string literals in JSX style objects, or `react/forbid-dom-props`-style config
  scoped pragmatically) so new hardcoded hex colors in `ui/` require justification.

## Implementation steps

1. Inventory: grep `ui/` for hex literals and `style={{`; produce the token list from the
   distinct values actually in use (merge near-duplicates deliberately, checking contrast
   isn't degraded — the WCAG AA pass must survive).
2. Add the token block + shared classes to `ui/index.css`; port the existing class rules to
   consume tokens.
3. Migrate `DebriefView`, `RemoteDebrief`, `TrainerView`, `MonitorSettings`,
   `ScenarioCreator` inline styles to classes/tokens (mechanical; screenshot-compare before/
   after).
4. Add the ESLint guard; fix or annotate any remaining intentional literals.
5. Run the axe/contrast E2E checks and eyeball every screen (lobby, solo, trainer, trainee,
   debrief, creator) against pre-change screenshots.

## Affected files/components

- `ui/index.css` (tokens + shared classes)
- `ui/components/Debrief/DebriefView.tsx`, `RemoteDebrief.tsx`
- `ui/remote/TrainerView.tsx`, `ui/components/Toolbar/MonitorSettings.tsx`,
  `ui/components/Scenario/ScenarioCreator.tsx`
- `eslint.config.js` (guard rule)
- `AGENTS.md` (styling convention note)

## Acceptance criteria

- All color/spacing values in the migrated files come from tokens or shared classes; zero
  raw hex literals in their JSX.
- Visual parity: before/after screenshots of every core screen show no unintended diffs;
  contrast E2E checks pass.
- Changing `--color-accent` in one place restyles buttons across solo, trainer, and debrief
  surfaces.
- New hex literals in `ui/` trigger a lint error.

## Complexity estimate

**M** — broad but mechanical, with visual-regression discipline as the main cost; ~2 days.

## Risks / dependencies

- Screenshot comparison is the safety net — do the migration in small commits per file.
- Sequence around other UI plans touching the same files (`unify-debrief-views.md`
  shrinks the debrief migration surface if it lands first; `extract-scenario-creator-model.md`
  doesn't conflict — it moves logic, not styles).
