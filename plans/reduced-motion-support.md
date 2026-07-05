# Respect prefers-reduced-motion

## Objective

Give vestibular-sensitive users an escape from the app's continuous animation: infinite
alarm blinking and 60 fps waveform sweep currently have no reduced-motion alternative
anywhere in the codebase.

## Rationale

A grep for `prefers-reduced-motion` returns nothing. `ui/index.css` declares infinite
animations at ~lines 682, 1173, 1237, 1270–1272, and 1438 (alarm pulses at 0.75–2.0 s
cycles among them), and every monitor band runs a persistent rAF sweep. WCAG 2.1 SC 2.3.3
(Animation from Interactions) and general vestibular-safety practice call for honoring the
OS-level reduced-motion preference. The PRD lists accessibility as a non-functional
requirement; the 2026-06 pass covered contrast only.

Waveform motion is the product's content — it should *not* be disabled by default under
reduced motion (a frozen monitor is useless), but decorative motion (blinking, pulsing,
sweep cosmetic effects) must calm down, and an explicit in-app setting can offer a static/
slow waveform mode for those who need it.

## Proposed solution

- CSS: add a global `@media (prefers-reduced-motion: reduce)` block in `ui/index.css` that
  replaces blink/pulse animations with steady high-visibility states (solid border/glow at
  the alarm color instead of flashing). Audit all `animation:`/`transition:` declarations
  and neutralize the infinite ones.
- The alarm *information* must survive: the steady treatment plus the glyphs from
  `accessible-alarm-semantics.md` keep severity legible without motion.
- Optional (decide during implementation): a "reduce waveform motion" toggle in
  `MonitorSettings` (persisted with the existing layout localStorage) that lowers canvas
  redraw rate or switches to a stepped update — implement only if cheap, otherwise defer
  and note in `docs/roadmap.md`.

## Implementation steps

1. Inventory every animation in `ui/index.css` (grep `animation`, `@keyframes`,
   `transition`) and classify: decorative-infinite (must stop), state-transition
   (acceptable), content (waveforms — keep).
2. Add the reduced-motion media block with steady replacements for each decorative-infinite
   animation.
3. Verify alarm severities remain visually distinct without blinking (depends on color +
   glyph; if `accessible-alarm-semantics.md` hasn't landed, use border weight/style as the
   non-motion differentiator).
4. Test via Playwright's `reducedMotion: 'reduce'` context option: extend `e2e/solo.spec.ts`
   with a check that alarm tiles have no running animations
   (`getComputedStyle(...).animationName === 'none'` or equivalent).
5. Manual check on macOS (Reduce Motion) across lobby, solo run with alarms, and debrief.

## Affected files/components

- `ui/index.css` (media query block)
- `e2e/solo.spec.ts` (reduced-motion spec)
- Optionally `ui/components/Toolbar/MonitorSettings.tsx` (waveform-motion toggle)

## Acceptance criteria

- With OS reduced-motion enabled: no infinitely-looping CSS animations run anywhere in the
  app; alarming tiles show a steady, clearly distinguishable treatment.
- Waveforms still render (content motion preserved by default).
- E2E reduced-motion spec passes; no visual regression under default motion settings.

## Complexity estimate

**S** — a CSS audit plus one media block and a test; under a day.

## Risks / dependencies

- Severity distinguishability without blink leans on the glyph work in
  `accessible-alarm-semantics.md`; sequence after it if possible (not a hard dependency —
  border-style differences suffice interim).
