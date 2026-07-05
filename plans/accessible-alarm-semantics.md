# Make alarm states accessible (colorblind-safe, screen-reader announced)

## Objective

Convey alarm priority through more than hue and blink rate: add glyph/text markers and
assistive-tech announcements so colorblind and screen-reader users can distinguish a
critical alarm from an advisory one. For a product whose core loop is "notice the alarm,
act", this is the highest-severity accessibility gap.

## Rationale

- Alarm severity is rendered purely as color + flash speed: `ui/index.css`
  (~lines 1240–1272) styles red/yellow/cyan with 0.75 s / 1.2 s / 2.0 s box-shadow pulses;
  `ui/components/Monitor/NumericTile.tsx` (~lines 15–22) and `MonitorBand.tsx`
  (~lines 33–35) only add a CSS class. A red-green colorblind user (~8% of men) cannot
  reliably tell critical from advisory.
- There is exactly one `aria-live` region in the app (the scenario-complete toast,
  `ui/pages/SimulationView.tsx` ~line 111). Vitals, alarm onsets, and event-log entries
  (`ui/components/RightPanel/RightPanel.tsx` ~lines 513–520) are silent to screen readers.
- Status is sometimes conveyed by bare emoji (`✓`/`❌` outcome at `SimulationView.tsx`
  ~line 128; `⏳`/`🩺` waiting states in `TraineeView.tsx` ~lines 54, 62) with no
  `aria-hidden`/text pairing, so screen readers announce arbitrary emoji names.
- Machine-control range sliders (`RightPanel.tsx` ~lines 254–266) show their value in a
  sibling `<span>` not associated via `aria-valuetext`.

The 2026-06 WCAG AA pass fixed contrast; it did not address non-color signaling or SR
output. The PRD explicitly lists "Colourblind-friendly mode" and "VoiceOver compatibility".

## Proposed solution

- Add a priority glyph to alarming tiles: a text/symbol marker rendered inside the tile
  (e.g. `!!!` / `!!` / `!`, or triangle/diamond/circle icons) alongside the existing color
  class, with matching `aria-label` text (e.g. "SpO2 88, low, critical alarm").
- Give each alarming `NumericTile` `role="status"` (or wire a single shared polite live
  region) announcing alarm transitions only — throttle so drifting values don't spam
  (announce on severity change, not on every tick).
- Add a polite `aria-live` region for event-log additions (new entries announced once).
- `aria-hidden` decorative emoji and ensure adjacent text carries the meaning.
- Add `aria-label` + `aria-valuetext` to the machine-control sliders.

## Implementation steps

1. Read `ui/components/Monitor/NumericTile.tsx`, `MonitorBand.tsx`,
   `ui/hooks/useAlarms.ts` (severity source), and the alarm CSS in `ui/index.css`.
2. Design the glyph treatment to fit the monitor aesthetic (small, corner-positioned;
   consult `docs/product.md`'s realistic-monitor principle — real monitors use `***`/`**`/
   `*` prefixes on alarm text, which is a clinically authentic choice).
3. Implement glyph + `aria-label` in `NumericTile`; severity-transition announcements via a
   custom hook (`useAlarmAnnouncements`) feeding one visually-hidden live region mounted in
   the monitor root — simpler to throttle centrally than per-tile `role="status"`.
4. Event-log live region in `RightPanel` (announce appended entry text).
5. Emoji + slider fixes as above.
6. Tests: unit-test the announcement hook's throttling/transition logic (pure); extend the
   existing axe checks (`@axe-core/playwright` is already used in `e2e/solo.spec.ts`) and
   add an E2E assertion that an alarming vital exposes the expected accessible name.
7. Manual VoiceOver/NVDA smoke pass; note results in the PR.

## Affected files/components

- `ui/components/Monitor/NumericTile.tsx`, `MonitorBand.tsx`
- `ui/hooks/useAlarms.ts` + new announcement hook
- `ui/components/RightPanel/RightPanel.tsx` (event-log live region, sliders)
- `ui/pages/SimulationView.tsx`, `ui/remote/TraineeView.tsx` (emoji)
- `ui/index.css` (glyph styles)
- `e2e/solo.spec.ts`, new UI unit tests

## Acceptance criteria

- Alarm severities are distinguishable with color removed (grayscale screenshot check).
- A screen reader announces alarm onset/escalation with vital name, value, and priority,
  and is not spammed by routine drift (test the hook's transition logic).
- Sliders announce label and current value; decorative emoji are hidden from AT.
- Existing axe E2E checks pass; no contrast regressions.

## Complexity estimate

**M** — several components plus a new announcement mechanism and tests; ~1–2 days.

## Risks / dependencies

- Glyph design must not clutter the monitor (product's realism principle) — the `***`
  convention from real monitors resolves the tension authentically.
- Pairs with `fix-alarm-severity-bands.md` (which fixes what severity *is*); this plan is
  presentation-layer and can land before or after, but announcing clinically-wrong
  severities is worse than silence — prefer landing the severity fix first.
